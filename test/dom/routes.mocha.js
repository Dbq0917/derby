const expect = require('chai').expect;
const racer = require('racer');
const sinon = require('sinon');

const { DerbyForClient } = require('../../src/Derby');
const domTestRunner = require('../../src/test-utils/domTestRunner');

describe('client routes', function() {
  domTestRunner.install({ jsdomOptions: { url: 'http://localhost/' } });
  let sandbox;

  afterEach(function() {
    if (sandbox) sandbox.restore();
    sandbox = null;
  });

  function createApp() {
    sandbox = sinon.createSandbox();
    const derby = new DerbyForClient();
    sandbox.stub(derby.App.prototype, '_init');
    const app = derby.createApp('route-test', '', {});
    app.model = racer.createModel();
    // Node resolves the server implementation of tracks by default. Use the
    // browser router here so the test exercises client page navigation. Restore
    // the shared setup function afterwards for the server-side suites.
    const serverTracks = require('tracks');
    const serverSetup = serverTracks.setup;
    require('tracks/lib/browser').setup(app);
    serverTracks.setup = serverSetup;
    app.views.register('TitleElement', '<title></title>');
    app.views.register('BodyElement', '<body><view is="{{$render.prefix}}Body"></view></body>');
    const titleElement = document.createElement('title');
    document.head.appendChild(titleElement);
    return app;
  }

  function setParams(page, url) {
    page.params = {
      url,
      query: {},
      method: 'get'
    };
  }

  it('drops stale route renders and tears down the previous page after the next view is ready', function() {
    const app = createApp();
    const routeRenders = {};
    let destroyedPage = null;

    app.views.register('list:Body', '<div id="list">{{_page.list}}</div>');
    app.views.register('one:Body', '<div id="one">one</div>');
    app.views.register('two:Body', '<div id="two">two</div>');
    app.views.register('three:Body', '<div id="three">three</div>');
    app.on('destroyPage', function(page) {
      destroyedPage = page;
    });

    // Render the list that should remain visible while the next route loads.
    const listPage = app.createPage();
    setParams(listPage, '/list');
    app.model.set('_page.list', 'list');
    listPage.render('list');

    ['one', 'two', 'three'].forEach(function(name) {
      app.get('/' + name, function(page, _model, _params, _next) {
        routeRenders[name] = function() {
          page.render(name);
        };
      });
    });

    app.history.push('/one', true);
    app.history.push('/two', true);
    app.history.push('/three', true);

    // No route has completed yet, so the list and its data are still intact.
    expect(document.body.textContent).to.equal('list');
    expect(app.model.get('_page.list')).to.equal('list');
    expect(destroyedPage).to.equal(null);
    expect(listPage._isDestroyed).to.equal(false);

    routeRenders.three();
    expect(document.body.textContent).to.equal('three');
    expect(destroyedPage).to.equal(listPage);
    expect(listPage._isDestroyed).to.equal(true);

    // The first route finished last. Its page is from an older generation and
    // must not replace the already-rendered third activity.
    routeRenders.one();
    expect(document.body.textContent).to.equal('three');
    expect(app.model.get('_page.list')).to.equal('list');
  });
});
