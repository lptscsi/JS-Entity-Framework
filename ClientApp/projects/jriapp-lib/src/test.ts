// This file is required by karma.conf.js and loads recursively all the .spec and framework files

// The library's test target has no polyfills entry, so zone.js itself must be loaded here
// before its testing bundle (the application project loads it from polyfills.ts instead).
import 'zone.js';
import 'zone.js/testing';
import { getTestBed } from '@angular/core/testing';
import { Utils } from './lib/jriapp_shared';

import {
  BrowserDynamicTestingModule,
  platformBrowserDynamicTesting
} from '@angular/platform-browser-dynamic/testing';

// First, initialize the Angular testing environment.
getTestBed().initTestEnvironment(
  BrowserDynamicTestingModule,
  platformBrowserDynamicTesting(), {
    teardown: { destroyAfterEach: false }
  }
);

// The task queue is a module-level singleton. A fakeAsync spec that ends with a queued task
// loses its timer together with its zone, which would leave the queue permanently wedged and
// break every later spec. Discard whatever is left after each spec so failures stay local.
afterEach(() => {
  Utils.queue.reset();
});
