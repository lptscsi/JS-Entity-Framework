/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
export * from "./jriapp_db/association";
export * from "./jriapp_db/child_dataview";
export * from "./jriapp_db/complexprop";
export type { DATA_OPER, DELETE_ACTION, FLAGS, REFRESH_MODE } from "./jriapp_db/const";
export * from "./jriapp_db/dataquery";
export * from "./jriapp_db/query-result";
export type { QueryPage, PageBoundaries } from "./jriapp_db/int";
export * from "./jriapp_db/dataview";
export * from "./jriapp_db/dbcontext";
export { DbSet } from "./jriapp_db/dbset";
export type { IDbSetConstructor, IInternalDbSetMethods } from "./jriapp_db/dbset";
export * from "./jriapp_db/dbsets";
export * from "./jriapp_db/entity_aspect";
export * from "./jriapp_db/error";
export type {
    IAssociationInfo, IDbSetConstuctorOptions, IDbSetLoadedArgs, IEntityItem, IErrorInfo, IColumn, IFilterInfo, IMetadata, 
    IQueryInfo, IQueryResult, IRowData, ISortInfo, IValidationErrorInfo
} from "./jriapp_db/int";


/** Version of the JRIApp data layer. */
export const VERSION = "1.1.0";
