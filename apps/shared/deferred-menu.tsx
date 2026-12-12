// Shows a menu's trigger button at once and loads the menu itself (Base UI Menu plus its positioning code) a moment
// after the page has loaded, so the menu stays out of the app's first download on a slow phone. A press before the
// menu has loaded opens it as soon as it arrives; if it cannot load (offline, old cached app), the button stays put.
import {
  cloneElement,
  useEffect,
  useState,
  type ComponentType,
  type ReactElement,
  type SyntheticEvent,
} from "react";
import { whenIdleAfterLoad } from "./when-idle";

export interface DeferredMenuProps {
  /** True when the user pressed the trigger before the menu had loaded. */
  defaultOpen?: boolean;
}

type TriggerProps = {
  onClick?: (event: SyntheticEvent) => void;
  onPointerEnter?: (event: SyntheticEvent) => void;
  onFocus?: (event: SyntheticEvent) => void;
  "aria-haspopup"?: "menu";
  "aria-expanded"?: boolean;
};

export function deferredMenu<P extends object>(
  load: () => Promise<{ default: ComponentType<P & DeferredMenuProps> }>,
) {
  let Loaded: ComponentType<P & DeferredMenuProps> | null = null;
  let pending: Promise<void> | undefined;
  const preload = () =>
    (pending ??= load().then(
      (module) => {
        Loaded = module.default;
      },
      (error: unknown) => {
        pending = undefined;
        throw error;
      },
    ));

  return function DeferredMenu({
    placeholder,
    ...props
  }: P & { placeholder: ReactElement<TriggerProps> }) {
    const [ready, setReady] = useState(() => Loaded !== null);
    const [openOnLoad, setOpenOnLoad] = useState(false);
    useEffect(() => {
      if (ready) return;
      let live = true;
      const cancel = whenIdleAfterLoad(() => {
        preload().then(
          () => live && setReady(true),
          () => undefined,
        );
      });
      return () => {
        live = false;
        cancel();
      };
    }, [ready]);
    if (ready && Loaded) {
      const Menu = Loaded;
      return <Menu {...(props as P)} defaultOpen={openOnLoad} />;
    }
    const warm = () => void preload().catch(() => undefined);
    return cloneElement(placeholder, {
      "aria-haspopup": "menu",
      "aria-expanded": false,
      onPointerEnter: warm,
      onFocus: warm,
      onClick: () => {
        preload().then(
          () => {
            setOpenOnLoad(true);
            setReady(true);
          },
          () => undefined,
        );
      },
    });
  };
}
