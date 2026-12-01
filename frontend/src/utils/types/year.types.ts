import { Semester } from "./semester.types";

export type MergedYearSummary = {
  id: number;
  name: string;
  isDemo?: boolean;
  isResidanat?: boolean;
};

export type Year = {
  id: number;
  name: string;
  isDemo?: boolean;
  isResidanat?: boolean;
  mergeGroupId?: string | null;
  mergedYears?: MergedYearSummary[];
  semeters: Semester[];
};

export type CreateYearRequest = {
  name: string;
  isDemo?: boolean;
  isResidanat?: boolean;
  mergedYearIds?: number[];
};

export type UpdateYearRequest = Partial<CreateYearRequest>;
