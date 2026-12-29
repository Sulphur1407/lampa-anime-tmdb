const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const code = require('node:fs').readFileSync('anime.js', 'utf8');

function fixture() {
    const f = {requests: [], buttons: [], components: {}, searches: []};
    const app = {
        Favorite: {continues(type) { assert.equal(type, 'anime'); return f.history || []; }},
        Api: {sources: {tmdb: {get(url, params, ok, fail) { f.requests.push({url,params,ok,fail}); }}}},
        Search: {addSource(s) { f.searches.push(s); }},
        Menu: {addButton(icon, title, action) { f.buttons.push(action); }},
        Component: {
            add(name, ctor) { f.components[name] = ctor; },
            get() { return function (options) {
                f.options = options;
                this.build = data => { f.rendered = data; };
                this.nextPageReuest = (o, ok, fail) => { f.page = {ok,fail}; };
                this.destroy = () => {};
            }; }
        }
    };
    const env = vm.createContext({window:{Lampa:app,appready:true},setTimeout,clearTimeout});
    vm.runInContext(code, env);
    vm.runInContext(code, env);
    return f;
}

test('one registration, no eager search, nine rows after route restoration', () => {
    const f = fixture();
    assert.equal(f.buttons.length,1);
    assert.equal(f.searches.length,1);
    assert.equal(f.searches[0].params.lazy,true);
    f.components.anime_likhtar({});
    assert.equal(f.options.categories.length,9);
    assert.equal(f.options.categories[3].title,'Найближчі прем’єри');
    assert.equal(f.requests.length,0);
});

test('filter live action, match English by ID and preserve poster', () => {
    const f = fixture();
    const card = {id:3,name:'作品',poster_path:'/uk',genre_ids:[16],origin_country:['JP']};
    f.searches[0].search({query:'Grand%20Blue'}, rows => f.rows=rows);
    f.requests[0].ok({results:[card,{genre_ids:[18],original_language:'ja'}]});
    f.requests[1].fail();
    f.requests[2].ok({results:[{id:2,name:'Wrong'},{id:3,name:'Correct',poster_path:'/en'}]});
    assert.equal(f.rows.length,1);
    assert.equal(f.rows[0].results.length,1);
    assert.equal(card.name,'Correct');
    assert.equal(card.poster_path,'/uk');
});

test('cancel stale results and complete an empty search', () => {
    const f=fixture(), s=f.searches[0];
    s.search({query:'old'},()=>assert.fail());
    s.onCancel();
    f.requests[0].fail(); f.requests[1].fail();
    s.search({query:'new'},rows=>f.rows=rows);
    f.requests[2].ok({}); f.requests[3].ok({results:[]});
    assert.equal(f.rows.length,0);
});

test('retry same page after failure and ignore callbacks after closing', () => {
    const f=fixture(), opts={page:2,params:{}};
    const screen=f.components.anime_likhtar_more(opts);
    screen.nextPageReuest(opts,assert.fail,()=>f.failed=true);
    f.page.fail();
    assert.equal(opts.page,1);
    assert.ok(f.failed);
    opts.page++;
    screen.nextPageReuest(opts,assert.fail,assert.fail);
    screen.destroy();
    f.page.ok({results:[]});
});

test('failed translation keeps original name', () => {
    const f=fixture();
    const screen=f.components.anime_likhtar_more({url:'discover/movie',params:{}});
    screen.build({results:[{id:8,title:'映画'}]});
    f.requests[0].fail();
    assert.equal(f.rendered.results[0].title,'映画');
});

test('show unfinished anime after top only for nonempty history', () => {
    const f = fixture();
    const screen = f.components.anime_likhtar({});
    const lines = f.options.categories.slice(0,3).map(row => ({...row, results: []}));
    screen.onLinesBuild(lines);
    assert.equal(lines.length, 3);
    f.history = [{id: 42}];
    screen.onLinesBuild(lines);
    assert.equal(lines[1].title, 'У топі');
    assert.equal(lines[2].title, 'Продовжити перегляд');
    assert.equal(lines[2].results, f.history);
    assert.equal(lines[3].title, 'Онгоїнги');
    assert.equal(f.requests.length, 0);
});
