// Lampa Anime TMDB 1.0.0 — requires Likhtar 3.0.
(function (app) {
    'use strict';

    var japanese = /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/;
    var english = Object.create(null);

    function day(offset) {
        var d = new Date();
        d.setDate(d.getDate() + offset);
        return [d.getFullYear(), ('0' + (d.getMonth() + 1)).slice(-2), ('0' + d.getDate()).slice(-2)].join('-');
    }

    function row(title, params, type) {
        params.with_genres = '16';
        params.with_keywords = '210024';
        params.sort_by = params.sort_by || 'popularity.desc';
        return {title: title, url: 'discover/' + (type || 'tv'), params: params};
    }

    function decade(start) {
        return row('Аніме ' + start + '-х', {
            'first_air_date.gte': start + '-01-01',
            'first_air_date.lte': (start + 9) + '-12-31',
            sort_by: 'vote_count.desc'
        });
    }

    function rows() {
        return [
            row('Прем’єри року', {first_air_date_year: new Date().getFullYear(), 'first_air_date.lte': day(0)}),
            row('У топі', {'vote_count.gte': 500, sort_by: 'vote_average.desc'}),
            row('Онгоїнги', {
                'air_date.gte': day(-7), 'air_date.lte': day(7),
                'first_air_date.lte': day(0), with_status: '0|2'
            }),
            row('Найближчі прем’єри', {
                'first_air_date.gte': day(1), 'first_air_date.lte': day(90),
                sort_by: 'first_air_date.asc'
            }),
            row('Варто переглянути', {
                with_status: '3', 'first_air_date.gte': (new Date().getFullYear() - 9) + '-01-01',
                sort_by: 'vote_count.desc', 'vote_average.gte': 7.5, 'vote_count.gte': 100
            }),
            decade(2010),
            decade(2000),
            row('Класика аніме', {
                'first_air_date.lte': '1999-12-31', sort_by: 'vote_count.desc'
            }),
            row('Повнометражні аніме', {
                'primary_release_date.lte': day(0), 'with_runtime.gte': 60,
                sort_by: 'vote_count.desc'
            }, 'movie')
        ];
    }

    // One English page per affected row. Never replace the artwork or synopsis.
    function translate(items, query, page, done) {
        var movie = query.url === 'search/movie' || query.url === 'discover/movie';
        var field = movie ? 'title' : 'name';
        var prefix = movie ? 'movie:' : 'tv:';
        var missing = items.filter(function (show) {
            if (!japanese.test(show[field] || '')) return false;
            var cached = english[prefix + show.id];
            if (!cached) return true;
            show[field] = cached;
            return false;
        });
        if (!missing.length) return done();

        var url = query.url + '?' + Object.keys(query.params).map(function (key) {
            return key + '=' + query.params[key];
        }).join('&');
        var finished = false;
        var timer = setTimeout(finish, 3000);
        function finish(data) {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            if (data && Array.isArray(data.results)) {
                data.results.forEach(function (show) {
                    if (show[field] && !japanese.test(show[field])) english[prefix + show.id] = show[field];
                });
                missing.forEach(function (show) {
                    if (english[prefix + show.id]) show[field] = english[prefix + show.id];
                });
            }
            done();
        }
        app.Api.sources.tmdb.get(url, {langs: 'en-US', page: page}, finish, function () { finish(); });
    }

    // Discover filters episode dates, but only TV details identify the season.
    var seasons = Object.create(null);

    function seasonRank(details) {
        var last = details.last_episode_to_air;
        var next = details.next_episode_to_air;
        var today = day(0);
        if (!last || !last.season_number || !last.air_date || last.air_date > today) return 0;
        var fresh = (details.seasons || []).some(function (season) {
            return season.season_number === last.season_number &&
                season.air_date >= day(-105) && season.air_date <= today;
        });
        if (!fresh) return 0;
        if (next && next.season_number === last.season_number &&
            next.air_date >= today && next.air_date <= day(7)) return 2;
        // A missing schedule is common near the end of the season.
        return !next && last.air_date >= day(-7) ? 1 : 0;
    }

    function seasonal(items, screen, done) {
        var queue = items.slice();
        var ranks = {};
        var remaining = queue.length;
        var settled = false;
        var timer = setTimeout(finish, 4500);

        function finish() {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (screen.closed) return;
            function group(rank) {
                return items.filter(function (item) { return ranks[item.id] === rank; });
            }
            done(group(2).concat(group(1)));
        }

        function worker() {
            if (settled || screen.closed || !queue.length) return;
            var id = queue.shift().id;
            function accept(rank) {
                ranks[id] = rank;
                if (!--remaining) finish();
                else worker();
            }
            var cached = seasons[id];
            if (cached && cached.until > Date.now() && cached.day === day(0)) return accept(cached.rank);
            app.Api.sources.tmdb.get('tv/' + id, {}, function (details) {
                if (!details || !details.id) return accept(0);
                var rank = seasonRank(details);
                var last = details.last_episode_to_air;
                seasons[id] = {
                    rank: rank, day: day(0), until: Date.now() + 6 * 3600000,
                    season: last && last.season_number,
                    episode: last && last.episode_number
                };
                accept(rank);
            }, function () { accept(0); });
        }
        if (!remaining) return finish();
        for (var i = 0; i < 4; i++) worker();
    }

    // Keep the release year in the metadata for details, history and search.
    function labeledCard(show, params, text) {
        var card = new app.Card(show, params);
        var create = card.create;

        card.create = function () {
            var result = create.apply(card, arguments);
            var label = card.render(true).querySelector('.card__age');
            if (label && text) label.textContent = text;
            return result;
        };
        return card;
    }

    function ongoingCard(show, params) {
        var last = seasons[show.id];
        var text = last && last.season > 0 && last.episode > 0 &&
            'Сезон ' + last.season + ' · Серія ' + last.episode;
        return labeledCard(show, params, text);
    }

    var months = 'січня лютого березня квітня травня червня липня серпня вересня жовтня листопада грудня'.split(' ');

    function premiereCard(show, params) {
        // TMDB supplies a calendar date, so avoid timezone conversion.
        var parts = (show.first_air_date || '').split('-');
        var month = months[Number(parts[1]) - 1];
        var text = month && Number(parts[2]) > 0 &&
            Number(parts[2]) + ' ' + month + ' ' + parts[0];
        return labeledCard(show, params, text);
    }

    function prepare(data, query, page, screen, done) {
        function ready(items) {
            data.results = items;
            translate(items, query, page, done);
        }
        if (!Array.isArray(data.results)) data.results = [];
        if (query.params['air_date.gte']) {
            data.cardClass = ongoingCard;
            seasonal(data.results, screen, ready);
        }
        else {
            if (query.params.sort_by === 'first_air_date.asc') data.cardClass = premiereCard;
            ready(data.results);
        }
    }

    // Only decorate this instance. Likhtar owns the renderer and network requests.
    function studio(name, options) {
        var Studio = app.Component.get(name);
        var screen = new Studio(options);
        var destroy = screen.destroy;
        screen.destroy = function () {
            screen.closed = true;
            return destroy.apply(screen, arguments);
        };
        return screen;
    }

    function animeScreen(options) {
        // Lampa may restore a route without its nested categories.
        options.categories = rows();
        var screen = studio('studios_main', options);
        var build = screen.build;
        screen.build = function (lines) {
            var pending = lines.length;
            if (!pending) return screen.empty();
            lines.forEach(function (line) {
                prepare(line, line, 1, screen, function () {
                    if (line.params['air_date.gte']) line.more = true;
                    if (!--pending && !screen.closed) {
                        var visible = lines.filter(function (row) { return row.results.length; });
                        if (visible.length) build.call(screen, visible);
                        else screen.empty();
                    }
                });
            });
        };
        screen.onLinesBuild = function (lines) {
            var history = app.Favorite.continues('anime');
            if (history.length) {
                var index = 0;
                while (index < lines.length && (lines[index].title === 'Прем’єри року' || lines[index].title === 'У топі')) index++;
                lines.splice(index, 0, {title: 'Продовжити перегляд', params: {}, results: history});
            }
            lines.forEach(function (line) {
                if (line.params.sort_by !== 'vote_average.desc') return;
                line.wide = true;
                line.results.forEach(function (show) {
                    show.promo_title = show.name || show.original_name;
                    show.promo = show.overview;
                });
            });
        };
        screen.onMore = function (line) {
            app.Activity.push({
                title: line.title, url: line.url, params: line.params,
                component: 'anime_likhtar_more', source: 'tmdb', page: 1
            });
        };
        return screen;
    }

    function moreScreen(options) {
        var screen = studio('studios_view', options);
        var build = screen.build;
        var next = screen.nextPageReuest; // Lampa's original spelling
        screen.build = function (data) {
            prepare(data, options, 1, screen, function () {
                if (!screen.closed) build.call(screen, data);
            });
        };
        screen.nextPageReuest = function (request, resolve, reject) {
            // InteractionCategory increments page before calling us, even on failure.
            var page = request.page;
            function failed() {
                if (screen.closed) return;
                request.page = page - 1;
                reject();
            }
            next.call(screen, request, function (data) {
                if (screen.closed) return;
                if (!data || !Array.isArray(data.results)) return failed();
                prepare(data, options, request.page, screen, function () {
                    if (screen.closed) return;
                    if (!data.results.length && request.page < data.total_pages) {
                        request.page++;
                        return screen.nextPageReuest(request, resolve, reject);
                    }
                    resolve(data);
                });
            }, failed);
        };
        return screen;
    }

    function animeSearch() {
        var generation = 0;

        function search(params, complete) {
            var current = ++generation;
            var rows = [];
            var pending = 2;

            ['tv', 'movie'].forEach(function (type, index) {
                var url = 'search/' + type;
                function finish() {
                    if (current !== generation) return;
                    if (--pending === 0) complete(rows.filter(Boolean));
                }

                // Lampa has already URL-encoded the search string.
                app.Api.sources.tmdb.get(url, {query: params.query, page: 1}, function (data) {
                    if (current !== generation) return;
                    if (!data || !Array.isArray(data.results)) return finish();
                    var items = data.results.filter(function (item) {
                        return (item.genre_ids || []).indexOf(16) !== -1 &&
                            (item.original_language === 'ja' ||
                             (type === 'tv' && (item.origin_country || []).indexOf('JP') !== -1));
                    });
                    if (!items.length) return finish();

                    rows[index] = {
                        title: type === 'tv' ? 'Аніме-серіали' : 'Аніме-фільми',
                        type: type, source: 'tmdb', results: items,
                        page: 1, total_pages: 1, total_results: items.length
                    };
                    translate(items, {url: url, params: {query: params.query}}, 1, finish);
                }, finish);
            });
        }

        return {
            title: 'TMDB Anime',
            params: {lazy: true},
            search: search,
            // Ignore stale callbacks without cancelling other users of TMDB.
            onCancel: function () { generation++; }
        };
    }

    function start() {
        if (window.lampaAnimeTmdbReady) return;
        app.Search.addSource(animeSearch());
        app.Component.add('anime_likhtar', animeScreen);
        app.Component.add('anime_likhtar_more', moreScreen);
        app.Menu.addButton('<svg><use xlink:href="#sprite-anime"></use></svg>', 'Anime', function () {
            app.Activity.push({
                title: 'Anime — TMDB', component: 'anime_likhtar',
                source: 'tmdb', url: '', page: 1
            });
        });
        window.lampaAnimeTmdbReady = true;
    }

    if (window.appready) start();
    else app.Listener.follow('app', function (event) {
        if (event.type === 'ready') start();
    });
})(window.Lampa);
