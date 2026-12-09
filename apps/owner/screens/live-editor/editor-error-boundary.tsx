// Owns the crash guard around one open editor body: a failing editor shows one plain sentence and never blanks the app.
// Excludes editor logic and saving; the screen resets it by changing the key when another target opens.
import { Component, type ReactNode } from "react";
import { pick, type Locale } from "./copy";

type Props = { locale: Locale; resetKey: string; children: ReactNode };
type State = { failed: boolean };

export class EditorErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidUpdate(previous: Props) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }

  render() {
    if (this.state.failed) {
      return (
        <p role="alert" className="text-sm text-destructive">
          {pick(this.props.locale, "This editor could not open. Close it and try again.", "تعذر فتح هذا المحرر. أغلقه وحاول مرة أخرى.")}
        </p>
      );
    }
    return this.props.children;
  }
}
