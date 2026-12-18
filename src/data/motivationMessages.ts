export const SPORTS_BALLS = ["soccer", "basketball", "football", "baseball", "tennis", "volleyball"] as const;
export type SportsBall = (typeof SPORTS_BALLS)[number];

// {name} is the athlete's nickname or first name; {days} is the streak length.
// <br> is where the header breaks the line, the only markup a template may carry.
export const MESSAGE_TEMPLATES = {
  summary: "Your week in review is ready,<br>{name}. Tap to see it.",
  welcome: "Welcome {name}!<br>Time to log some data.",
  comeback: "Welcome back! Every step counts, {name}.",
  pb: "New personal best! Keep pushing, {name}!",
  timePb: "{name}, that’s a personal best! Keep it up.",
  bigWin: "Big win - your effort showed out there.",
  scoreboard: "On the scoreboard this week. Nice job.",
  streak: "You’re on a {days}-day streak. Keep going!",
} as const;
