export type IdeationFunnelStage = 'TOFU' | 'MOFU' | 'BOFU' | 'Retention';

export interface IdeationProduct {
  id: string;
  name: string;
  description?: string;
  confirmed: boolean;
}

export interface IdeationSpecificIdea {
  id: string;
  genericId: string;
  pillarId: string;
  valueId: string;
  title: string;
  specificQuestion: string;
  angle: string;
  keyMessage: string;
  primaryFunnel: IdeationFunnelStage;
  cta: string;
  productIds: string[];
  status?: 'ready' | 'scripted';
  subIdeas?: IdeationSpecificIdea[];
}

export interface IdeationGeneric {
  id: string;
  pillarId: string;
  valueId: string;
  name: string;
  specificIdeas: IdeationSpecificIdea[];
}

export interface IdeationPillar {
  id: string;
  valueId: string;
  name: string;
  problemDomain: string;
  generics: IdeationGeneric[];
}

export interface IdeationContentValue {
  id: string;
  name: string;
  percentage: number;
  funnelSplit: Partial<Record<IdeationFunnelStage, number>>;
  rationale: string;
  pillars: IdeationPillar[];
}

export interface ContentIdeationTree {
  schemaVersion: '1.0';
  planId: string;
  createdAt: string;
  mainNiche: string;
  products: IdeationProduct[];
  specificNiche: string;
  audience: string;
  brandObjective: string;
  secondaryObjective?: string;
  objectiveFunnelSummary: string;
  targetCounts: {
    pillarsPerValue: number;
    genericsPerPillar: number;
    specificsPerGeneric: number;
  };
  values: IdeationContentValue[];
}

export interface IdeationLineage {
  tree: ContentIdeationTree;
  value: IdeationContentValue;
  pillar: IdeationPillar;
  generic: IdeationGeneric;
  idea: IdeationSpecificIdea;
  linkedProducts: IdeationProduct[];
}
