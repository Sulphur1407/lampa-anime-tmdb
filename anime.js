// Lampa Anime TMDB 0.2.0 — requires Likhtar (studios_main).
(function (app) {
    'use strict';

    function start() {
        if (window.lampaAnimeTmdbReady) return;

        app.Menu.addButton('<svg><use xlink:href="#sprite-anime"></use></svg>', 'Anime', function () {
            app.Activity.push({
                title: 'Anime — TMDB',
                component: 'studios_main',
                url: '',
                page: 1,
                categories: [{
                    title: 'Популярне зараз',
                    url: 'discover/tv',
                    params: {
                        with_genres: '16',
                        with_keywords: '210024',
                        sort_by: 'popularity.desc'
                    }
                }]
            });
        });
        window.lampaAnimeTmdbReady = true;
    }

    if (window.appready) start();
    else app.Listener.follow('app', function (event) {
        if (event.type === 'ready') start();
    });
})(window.Lampa);
