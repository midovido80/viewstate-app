/** One approved Kuwait area list for both apps, so a request's areas always
 * mean the same thing in ViewState. */
export {
  KUWAIT_GOVERNORATES,
  getAreaById,
  getAreasByGovernorate,
  searchAreasSorted,
} from "../../mobile/constants/kuwait-areas";
import { getAreaById } from "../../mobile/constants/kuwait-areas";

export const areaName = (id: string): string =>
  getAreaById(id)?.ar ?? "منطقة غير معروفة";
