import { createContext } from "react";

/**
 * How far the docked Android tab bar sits above the screen's bottom edge. The keyboard slides over
 * the bar rather than the bar leaving, so keyboard lifts subtract it.
 */
export const AndroidTabBarInsetContext = createContext(0);
