import type { ComponentType, SVGProps } from "react";
import SoccerIcon from "@/icons/ball-soccer.svg?react";
import BasketballIcon from "@/icons/ball-basketball.svg?react";
import FootballIcon from "@/icons/ball-football.svg?react";
import BaseballIcon from "@/icons/ball-baseball.svg?react";
import TennisIcon from "@/icons/ball-tennis.svg?react";
import VolleyballIcon from "@/icons/ball-volleyball.svg?react";
import type { SportsBall } from "../../data/motivationMessages";

const BALL_ICONS: Record<SportsBall, ComponentType<SVGProps<SVGSVGElement>>> = {
  soccer: SoccerIcon,
  basketball: BasketballIcon,
  football: FootballIcon,
  baseball: BaseballIcon,
  tennis: TennisIcon,
  volleyball: VolleyballIcon,
};

export function SportsBallIcon({ ball, ...props }: { ball: SportsBall } & SVGProps<SVGSVGElement>) {
  const Icon = BALL_ICONS[ball];
  return <Icon data-ball={ball} {...props} />;
}
