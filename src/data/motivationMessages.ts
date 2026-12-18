export const SPORTS_BALLS = ["soccer", "basketball", "football", "baseball", "tennis", "volleyball"] as const;
export type SportsBall = (typeof SPORTS_BALLS)[number];

// {name} is filled in at render time; <br> is where the header breaks the line.
export const WELCOME_TEMPLATE = "Welcome {name}!<br>Time to log some data.";
export const SUMMARY_TEMPLATE = "Your week in review is ready,<br>{name}. Tap to see it.";
