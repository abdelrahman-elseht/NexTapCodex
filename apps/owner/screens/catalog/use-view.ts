// Owns which part of the Products page is open: the list, one product's page, or the add form. Kept in the address, so
// the phone's Back goes to the list and the list keeps its search, tab and place.
import { useEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

export function useView() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const product = params.get("product"), adding = params.get("view") === "add";
  const onList = !product && !adding;
  const listAt = useRef(0);
  useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo?.(0, onList ? listAt.current : 0);
  }, [product, adding]);
  const open = (next: Record<string, string>) => {
    if (onList && typeof window !== "undefined") listAt.current = window.scrollY;
    setParams(next, { state: { fromList: true } });
  };
  return {
    product, adding,
    openProduct: (id: string) => open({ product: id }),
    openAdd: () => open({ view: "add" }),
    close() {
      if ((location.state as { fromList?: boolean } | null)?.fromList) void navigate(-1);
      else setParams({}, { replace: true });
    },
  };
}
