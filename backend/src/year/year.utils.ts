import { DataSource, EntityManager } from 'typeorm';
import { MergedYearSummary, Year } from './entities/year.entity';

/**
 * Returns all year IDs accessible for a given year, including the year itself
 * and any years that share the same non-null `mergeGroupId`.
 */
export async function getAccessibleYearIds(
  source: DataSource | EntityManager,
  year: Pick<Year, 'id' | 'mergeGroupId'> | number | null | undefined,
): Promise<number[]> {
  if (!year) return [];

  const yearRepo = source.getRepository(Year);
  const resolved =
    typeof year === 'number'
      ? await yearRepo.findOne({
          where: { id: year },
          select: { id: true, mergeGroupId: true },
        })
      : year;

  if (!resolved) return [];
  if (!resolved.mergeGroupId) return [resolved.id];

  const groupYears = await yearRepo.find({
    where: { mergeGroupId: resolved.mergeGroupId },
    select: { id: true },
  });

  const ids = new Set<number>([resolved.id, ...groupYears.map((y) => y.id)]);
  return Array.from(ids);
}

/**
 * Returns summary info for all other years merged with `year`.
 */
export async function getMergedYearSummaries(
  source: DataSource | EntityManager,
  year: Pick<Year, 'id' | 'mergeGroupId'> | null | undefined,
): Promise<MergedYearSummary[]> {
  if (!year?.mergeGroupId) return [];

  const groupYears = await source.getRepository(Year).find({
    where: { mergeGroupId: year.mergeGroupId },
    select: { id: true, name: true, isDemo: true, isResidanat: true },
    order: { id: 'ASC' },
  });

  return groupYears
    .filter((y) => y.id !== year.id)
    .map((y) => ({
      id: y.id,
      name: y.name,
      isDemo: y.isDemo,
      isResidanat: y.isResidanat,
    }));
}
