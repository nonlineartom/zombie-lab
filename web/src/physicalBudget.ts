// All experiments keep the eleven distinct bodies. Larger district pools
// add one or two copies of the six rigs with compact walking controllers.
export const physicalBudgets=[11,17,23] as const;
export function physicalBudget(crowd:number,requested?:number) {
  return physicalBudgets.find(n=>n===requested&&n+11<=crowd)??physicalBudgets[0];
}
