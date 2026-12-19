// Owns which models the bot uses in this environment. No provider is wired yet: the first real check (does the decision
// model understand Egyptian voice notes?) needs paid keys and the owner's yes, so both models are the unconfigured
// stand-ins and the bot runs on buttons, number patterns and exact names. A provider adapter plugs in here.
import { unconfiguredDecisionModel, unconfiguredTextModel, type DecisionModel, type TextModel } from "./models";

export function botModels(): { decision: DecisionModel; text: TextModel } {
  return { decision: unconfiguredDecisionModel, text: unconfiguredTextModel };
}
