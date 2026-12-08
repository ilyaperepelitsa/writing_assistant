import type { BoardView } from "@writing-assistant/contracts";
import { createContext, useContext } from "react";
import type { Actions } from "../state/actions";
import type { State } from "../state/reducer";
import type { Spine } from "../state/selectors";

// What every part of the board needs from the app: the actions, the transient state, and a way
// to say which element should have focus once the server's view has replaced the screen.
export type BoardCtx = {
  /** The view on screen, for what a popover reads: roles, inherited ranges, what could connect. */
  view: BoardView;
  actions: Actions;
  ui: State["ui"];
  /** The board's rows, for what needs to know the other points ("Move under…"). */
  rows: Spine;
  /** Focus returns to the element carrying this node id (5.11) after the view is redrawn. */
  remember: (id: string) => void;
};

export const BoardContext = createContext<BoardCtx | null>(null);

export function useBoard(): BoardCtx {
  const ctx = useContext(BoardContext);
  if (!ctx) throw new Error("The board's parts are only drawn inside the board.");
  return ctx;
}
