import {originalMoves,closingChoices,type ClosingMove} from './closingStep.ts';

// Same three ways to aim, now with independent control of the stride.
// Leading indices preserve the exact older four actions and their data.
export const cutMoves:readonly ClosingMove[]=[
  ...originalMoves,[0,-1],[0,1],[.425,0],[.425,-1],[.425,1],
];
export const cutChoices=[...closingChoices,'trim','arc','medium','mediumShort','mediumWide'] as const;
