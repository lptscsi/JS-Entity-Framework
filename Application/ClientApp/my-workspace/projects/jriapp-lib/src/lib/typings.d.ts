/// <reference types="./typings.d.ts" />

import { Dayjs, ConfigType } from '../../../assets/dayjs/dayjs';

declare global {
  /** Optional application configuration read when JRIApp starts. */
  var jriapp_config: any;

  /** Global date factory provided by the application's script bundle. */
  const dayjs: {
    // Basic initialization
    /** Creates a date wrapper for the supplied value or the current time if omitted. */
    (date?: ConfigType): Dayjs;
    // Strict parsing initialization signature
    /** Parses text using the supplied formats. Strict mode requires an exact match. */
    (date: string, format: string | string[], strict: boolean): Dayjs;
    /** Parses text with explicit formats, locale and strictness. */
    (date: string, format: string | string[], locale: string, strict: boolean): Dayjs;

    /** Installs a plugin on the shared date factory. */
    extend(plugin: any, option?: any): any;
  };
  
  // Expose the global window plugin object loaded by angular.json
  /** Plugin that enables parsing dates against supplied formats. */
  const dayjs_plugin_customParseFormat: any;
}

export {};