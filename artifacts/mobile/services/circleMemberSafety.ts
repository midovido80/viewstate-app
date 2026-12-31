import type {CloudRequest} from './workspaceCloud';
import type {AccountStorage} from './accountScope';
export type ReportInput={circle:string;user:string;category:string;details:string};
export function createCircleReportSender(_request:CloudRequest,_storage:AccountStorage,_newId:()=>string){
 return {async send(_input:ReportInput):Promise<{id:string;status:string}>{throw Error('REPORT_NOT_IMPLEMENTED');}};
}
export function visibleSharedRequirement(row:{id:string;budget_visible?:boolean;facts?:unknown}):unknown{return row.facts;}
