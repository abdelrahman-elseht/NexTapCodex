// Owns which part of the Products page is open: the list, one product's page, the Menu times page (with its time window),
// or the list with the new-product window.
// Kept in the address, so the phone's Back closes it and the list keeps its search, tab and place.
import { useEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

export function useView() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const product = params.get("product"), adding = params.get("view") === "add", times = params.get("view") === "times";
  // The Menu times page's window: "new", or the id of the time being changed.
  const time = times ? params.get("time") : null;
  const onList = !product && !times;
  const listAt = useRef(0);
  useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo?.(0, onList ? listAt.current : 0);
  }, [product, times]);
  const open = (next: Record<string, string>) => {
    if (onList && typeof window !== "undefined") listAt.current = window.scrollY;
    setParams(next, { state: { fromList: true } });
  };
  return {
    product, adding, times, time,
    openProduct: (id: string) => open({ product: id }),
    openAdd: () => open({ view: "add" }),
    openTimes: () => open({ view: "times" }),
    openTime: (id: string) => setParams({ view: "times", time: id }, { state: { fromTimes: true } }),
    closeTime() {
      if ((location.state as { fromTimes?: boolean } | null)?.fromTimes) void navigate(-1);
      else setParams({ view: "times" }, { replace: true });
    },
    close() {
      if ((location.state as { fromList?: boolean } | null)?.fromList) void navigate(-1);
      else setParams({}, { replace: true });
    },
  };
}
