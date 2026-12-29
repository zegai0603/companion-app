import { assistant } from "./assistant";
import { auth } from "./auth";
import { calendar } from "./calendar";
import { common } from "./common";
import { goals } from "./goals";
import { insights } from "./insights";
import { money } from "./money";
import { tasks } from "./tasks";
import { today } from "./today";

// One dictionary per area so screens can be translated independently.
// A key defined in two areas must carry the same translation.
export const zhCN: Record<string, string> = {
  ...common,
  ...today,
  ...money,
  ...tasks,
  ...goals,
  ...insights,
  ...auth,
  ...calendar,
  ...assistant,
};
