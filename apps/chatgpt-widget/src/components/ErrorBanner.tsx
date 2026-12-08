import { NAMES } from "../copy";
import { errorText } from "../lib/codes";
import type { UiError } from "../state/reducer";

type Props = { error: UiError | null; onRetry: () => void };

/** What no single node can show: the board failed to load, or it changed under the writer. */
export function showsInBanner(error: UiError | null): error is UiError {
  return error !== null && (error.at === undefined || error.code === "version_conflict");
}

export function ErrorBanner({ error, onRetry }: Props) {
  if (!showsInBanner(error)) return null;
  const retry = error.code !== "version_conflict" && error.code !== "unknown_session";
  return (
    <div className="wg-banner" data-error>
      <p>{errorText(error.code)}</p>
      {retry && (
        <button type="button" className="wg-button" onClick={onRetry}>
          {NAMES.tryAgain}
        </button>
      )}
    </div>
  );
}
