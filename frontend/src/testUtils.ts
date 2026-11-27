import type { Deal } from "./types";

export const mkDeal = (id: number, stage: Deal["stage"], position = 0, title = `Сделка ${id}`): Deal => ({
  id,
  title,
  amount: "1000",
  stage,
  position,
  client_id: 1,
  client_name: "Ромашка",
  created_at: "",
  updated_at: "",
});

/** Минимальный DataTransfer для fireEvent: jsdom его не реализует. */
export const dataTransfer = () => ({ effectAllowed: "", setData: () => {}, getData: () => "" });
