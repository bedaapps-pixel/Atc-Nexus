import type { Story } from "./kit";
import { ofBuying } from "./buying";
import { ofData } from "./data";
import { ofFollowing } from "./following";
import { ofMaterials } from "./materials";
import { ofOrders } from "./orders";
import { ofOverview } from "./overview";
import { ofPlan } from "./plan";
import { ofReports } from "./reports";
import { ofShortages } from "./shortages";
import { ofTasks } from "./tasks";

export const STORIES: Record<string, Story<unknown>> = {
  "/data": ofData,
  "/overview": ofOverview,
  "/orders": ofOrders,
  "/shortages": ofShortages,
  "/materials": ofMaterials,
  "/plan": ofPlan,
  "/procurement": ofBuying,
  "/tasks": ofTasks,
  "/following": ofFollowing,
  "/reports": ofReports,
};
