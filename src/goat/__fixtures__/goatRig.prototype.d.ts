// Types for the prototype engine next to this file. The parity test
// loads it to compare against the port. TypeScript doesn't check the
// JavaScript file itself, and the app never imports it.
import type { GoatRig as PortedGoatRig } from "../goatRig";

export declare const GoatRig: typeof PortedGoatRig;
