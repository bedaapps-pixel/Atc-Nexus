/** The words of the accounts and of the rights (T119). The names of the rights are those of `backend/team/rights.py`: accounts.test.tsx holds them together. */
import type { Account, Has, Role } from "../api/accounts";
import type { Right } from "../api/session";
import type { Tone } from "../words";

const them = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const ROLES: Record<Role, string> = { super_admin: "Super Admin", engineer: "Engineer", viewer: "Viewer" };
export const RIGHTS: Record<Right | "rules", { label: string; means: string }> = {
  read: { label: "Look at every page", means: "Materials, orders, procurement, reports" },
  tasks: { label: "Take part in tasks", means: "Give a task, comment, and finish or hand over one's own" },
  export: { label: "Take Excel files", means: "The green Export on every page" },
  assistant: { label: "Ask the assistant", means: "Questions about the plan, in words. Never a change of its own" },
  reasons: { label: "Write reasons and marks", means: "Why an order did not start, that a message was copied" },
  publish: { label: "Upload and publish", means: "New files become the plan everyone sees" },
  leave_out: { label: "Leave materials out", means: "They raise no alert, for everybody" },
  deduct: { label: "Take off what is written twice", means: "With proof. It changes what is to be bought" },
  tasks_all: { label: "Manage every task", means: "Hand over or finish the task of somebody else" },
  restore: { label: "Go back to an earlier plan", means: "One of the ten that are kept" },
  accounts: { label: "Accounts and settings", means: "Make, change and close accounts, give rights" },
  activity: { label: "See the activity", means: "Who did what, and errors that happened" },
  rules: { label: "Change how Nexus counts", means: "The rules are fixed and stand under How Nexus counts" },
};
export const HAS: Record<Has, { label: string; tone: Tone }> = {
  yes: { label: "Yes", tone: "success" },
  given: { label: "If given", tone: "info" },
  no: { label: "No", tone: "neutral" },
};
export const STATE: Record<Account["state"], { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "success" },
  waits: { label: "Waits for the first sign-in", tone: "warning" },
  closed: { label: "Closed", tone: "neutral" },
};

export const ACCOUNTS = {
  title: "Accounts",
  add: "New account",
  search: "Name, department",
  columns: { person: "Person", role: "Role", given: "Rights given beside the role", department: "Department", lastSignIn: "Last sign-in", tasks: "Open tasks", state: "State" },
  stateMeans: "Whether the person can sign in.",
  none: "None",
  never: "Never",
  foot: "An account is closed and never deleted: what the person did stays under their name.",
  failed: "The accounts could not be read",
  noneFits: "No account fits",
};
export const ACCOUNT_ROWS = { one: "account", other: "accounts" };
export const TABLE = {
  title: "Who may do what",
  says: "Rights come with the role. “If given” is given to one person by name, in the panel of the account. The server looks at them each time something is asked for, whatever the page shows.",
  may: "May",
  failed: "The rights could not be read",
};
export const RIGHT_ROWS = { one: "right", other: "rights" };

/** What is said of a person, on the panel of the account and on My account. */
export const SAID = {
  name: "Name to sign in with",
  nameHint: "Letters, digits and . _ - + @. It never changes.",
  fullName: "Full name",
  position: "Position",
  department: "Department",
  email: "E-mail",
  emailHint: "Nexus sends nothing to it.",
  since: "Account since",
};
export const PANEL = {
  role: "Role",
  rights: "Rights",
  withRole: "With the role",
  notWithRole: "Not with this role",
  given: "Given to this person",
  person: "Name, position and e-mail",
  save: "Save the changes",
  back: "Undo the changes",
  saved: (name: string) => `The account of ${name} is changed.`,
  gone: "There is no such account",
  goneMeans: "The address names one that is not in the list.",
  last: "This is the last Super Admin who can sign in, so the role stays and the account stays open. Make somebody else a Super Admin first.",
  closed: "This account is closed. Role and rights stay as they were, for when it is opened again.",
  /** Before it is saved. */
  gets: (name: string, rights: string) => `${name} gets: ${rights}.`,
  loses: (name: string, rights: string) => `${name} loses: ${rights}.`,
  same: (name: string) => `${name} may do the same as before.`,
  signedOut: (name: string) => `${name} is signed out everywhere, since the role is a lower one.`,
  self: "This is your own account: it counts for you at once.",
  may: (name: string, rights: string) => `${name || "This person"} may: ${rights}.`,
  /** What somebody else did to it, after a refusal. */
  now: (what: string, was: string, is: string) => `${what}: ${was} before, ${is} now`,
  sameNow: "What stands here is the same as before. Somebody gave a new password, or saved it once more.",
};
export const MAKE = {
  sub: "It waits for the first sign-in",
  save: "Make the account",
  done: (name: string) => `The account of ${name} is made`,
  open: "Open the account",
  another: "Make another account",
};
export const PASSWORD = {
  title: "Password",
  button: "Give a new temporary password",
  confirm: "Give a new password",
  asks: (name: string) => `Give ${name} a new password?`,
  body: (name: string) => `The one that ${name} has stops at once, and ${name} is signed out everywhere.`,
  own: "Your own password you change with the one you have, under My account.",
  temporary: "Temporary password",
  once: (name: string) => `It is shown only now, and nowhere again. Tell it to ${name}, who chooses a password of their own at the first sign-in.`,
  copy: "Copy the password",
  copied: "The password is copied.",
};
export const CLOSE = {
  title: "Close the account",
  means: (name: string) => `${name} cannot sign in any more. What they did stays under their name, and the account can be opened again.`,
  to: (n: number) => `Who takes the ${them(n, "open task", `${n} open tasks`)}?`,
  choose: "Choose a person",
  missing: (n: number) => `Choose who takes ${them(n, "it", "them")}. A task without a person is seen by nobody.`,
  asks: (name: string) => `Close the account of ${name}?`,
  body: (name: string, n: number, to: string) => `${name} is signed out at once.${n ? ` ${them(n, "The open task goes", `The ${n} open tasks go`)} to ${to}.` : ""}`,
  self: " This is your own account: you are signed out, and somebody else has to open it again.",
  done: (name: string) => `The account of ${name} is closed.`,
};
export const OPEN = {
  title: "Open the account again",
  means: (rights: string) => `It opens with the password and the rights it had: ${rights}.`,
  done: (name: string) => `The account of ${name} is open again.`,
};

export const ME = {
  title: "My account",
  about: "About me",
  aboutNote: "Everybody who uses Nexus sees your name, position and photo. Your department and e-mail are seen by a Super Admin.",
  photo: "Photo",
  pick: "Choose a photo",
  another: "Choose another photo",
  takeAway: "Take the photo away",
  photoHint: "Its middle is cut to a square on this computer, and only that is sent.",
  noPhoto: "This file cannot be read as a photo. Choose a PNG, a JPEG or a WebP.",
  photoDone: "Your photo is changed.",
  photoGone: "Your photo is taken away.",
  save: "Save",
  saved: "What is said of you is changed.",
  meanwhile: "Somebody changed your account meanwhile, so nothing of yours was saved. This is how it stands now:",
  may: "What I may do",
  mayNote: "A Super Admin gives rights and takes them away.",
  password: "Password",
  passwordNote: "With a new one you stay signed in here, and are signed out everywhere else.",
  change: "Change my password",
  failed: "Your account could not be read",
};
