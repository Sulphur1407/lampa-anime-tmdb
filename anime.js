// Lampa Anime TMDB 0.1.0
(function (app) {
    'use strict';

    var key = 'anime_tmdb';
    var query = 'discover/tv?with_genres=16&with_keywords=210024&sort_by=popularity.desc';

    function category(params, done, empty) {
        // Keep TMDB's source and query on the row for More and card navigation.
        app.Api.sources.tmdb.get(query, {page: 1}, function (row) {
            if (!row || !row.results || !row.results.length) return empty();
            row.title = 'Популярне зараз';
            done([row]);
        }, empty);
    }

    function start() {
        var sources = app.Api && app.Api.sources;
        if (!sources || sources[key] || !sources.tmdb || !sources.tmdb.get ||
            !app.Menu || !app.Menu.addButton || !app.Router || !app.Router.call) return;

        // TMDB owns the requests. Lampa already clears that client's queue.
        sources[key] = {category: category, clear: function () {}};
        app.Menu.addButton('<svg><use xlink:href="#sprite-anime"></use></svg>', 'Anime', function () {
            app.Router.call('category', {
                title: 'Anime — TMDB',
                url: 'tv',
                source: key
            });
        });
    }

    if (!app) return;
    if (window.appready) start();
    else app.Listener.follow('app', function (event) {
        if (event.type === 'ready') start();
    });
})(window.Lampa);
