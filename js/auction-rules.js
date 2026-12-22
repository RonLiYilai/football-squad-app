import { groupOf } from "./data.js";

export function seatLeft(squad, group, seats) {
  const taken = squad.filter((player) => groupOf(player.role) === group).length;
  return Math.max(0, (seats[group] || 0) - taken);
}

export function squadFull(squad, seats) {
  return Object.keys(seats).every((group) => seatLeft(squad, group, seats) === 0);
}

// 双方都空着该位置才竞价。只剩一方有空位时，以 autoPrice 直接归该方。
// 该方余额不够支付 autoPrice 时，这名球员不能成交。
export function assignmentMode(sides, group, seats, autoPrice) {
  const open = ["a", "b"].filter((id) => seatLeft(sides[id].squad, group, seats) > 0);
  if (!open.length) return { type: "none" };
  if (open.length === 1) {
    const side = open[0];
    if (sides[side].money < autoPrice) return { type: "broke", side };
    return { type: "auto", side, price: autoPrice };
  }
  return { type: "bid" };
}
