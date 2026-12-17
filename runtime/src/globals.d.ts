/**
 * The globals that echarts and sql.js set as classic scripts before the runtime module.
 */

/** The echarts library. */
declare const echarts: typeof import("echarts");
/** The function that loads sql.js. */
declare const initSqlJs: typeof import("sql.js").default;
