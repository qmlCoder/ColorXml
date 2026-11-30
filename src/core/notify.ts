import { ElMessage } from "element-plus";

type Kind = "success" | "warning" | "info" | "error";

/** 统一的消息提示：相同内容合并，避免连续操作时刷屏 */
export function notify(message: string, kind: Kind = "success") {
  ElMessage({
    message,
    type: kind,
    grouping: true,
    offset: 62,
    duration: kind === "error" ? 4200 : 2400,
  });
}
