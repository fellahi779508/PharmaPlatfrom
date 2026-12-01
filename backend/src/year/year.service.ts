import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateYearDto } from './dto/create-year.dto';
import { UpdateYearDto } from './dto/update-year.dto';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { MergedYearSummary, Year } from './entities/year.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nContext, I18nService } from 'nestjs-i18n';
import { randomUUID } from 'crypto';
import { getMergedYearSummaries } from './year.utils';

@Injectable()
export class YearService {
  constructor(
    @InjectRepository(Year) private readonly yearRepository: Repository<Year>,
    private readonly dataSource: DataSource,
    private readonly i18n: I18nService,
  ) {}

  private get currentLang(): string {
    return I18nContext.current()?.lang!;
  }

  private async attachMergedYearsToList(years: Year[]): Promise<Year[]> {
    const groupIds = Array.from(
      new Set(years.map((y) => y.mergeGroupId).filter((g): g is string => Boolean(g))),
    );
    if (groupIds.length === 0) {
      return years.map((y) => ({ ...y, mergedYears: [] }));
    }

    const groupMembers = await this.yearRepository.find({
      where: { mergeGroupId: In(groupIds) },
      select: { id: true, name: true, isDemo: true, isResidanat: true, mergeGroupId: true },
      order: { id: 'ASC' },
    });

    const byGroup = new Map<string, MergedYearSummary[]>();
    for (const member of groupMembers) {
      if (!member.mergeGroupId) continue;
      const list = byGroup.get(member.mergeGroupId) ?? [];
      list.push({
        id: member.id,
        name: member.name,
        isDemo: member.isDemo,
        isResidanat: member.isResidanat,
      });
      byGroup.set(member.mergeGroupId, list);
    }

    return years.map((y) => ({
      ...y,
      mergedYears: y.mergeGroupId
        ? (byGroup.get(y.mergeGroupId) ?? []).filter((m) => m.id !== y.id)
        : [],
    }));
  }

  private async cleanupSingletonGroup(
    manager: EntityManager,
    groupId: string | null | undefined,
  ): Promise<void> {
    if (!groupId) return;
    const repo = manager.getRepository(Year);
    const remaining = await repo.find({
      where: { mergeGroupId: groupId },
      select: { id: true, mergeGroupId: true },
    });
    if (remaining.length === 1) {
      remaining[0].mergeGroupId = null;
      await repo.save(remaining[0]);
    }
  }

  private async applyMergedYears(
    manager: EntityManager,
    year: Year,
    mergedYearIds: number[],
  ): Promise<void> {
    const repo = manager.getRepository(Year);
    const targetIds = Array.from(
      new Set(mergedYearIds.map((v) => Number(v)).filter((v) => Number.isInteger(v) && v !== year.id)),
    );

    const oldGroupId = year.mergeGroupId;

    if (targetIds.length === 0) {
      year.mergeGroupId = null;
      await repo.save(year);
      await this.cleanupSingletonGroup(manager, oldGroupId);
      return;
    }

    const targets = await repo.find({ where: { id: In(targetIds) } });
    if (targets.length !== targetIds.length) {
      throw new NotFoundException(
        this.i18n.translate('errors.year.not_found', {
          lang: this.currentLang,
        }),
      );
    }

    const groupId = oldGroupId ?? randomUUID();

    // Any previous members of oldGroupId that were unselected leave the group
    if (oldGroupId) {
      const previousMembers = await repo.find({ where: { mergeGroupId: oldGroupId } });
      const removedMembers = previousMembers.filter(
        (m) => m.id !== year.id && !targetIds.includes(m.id),
      );
      if (removedMembers.length > 0) {
        for (const m of removedMembers) {
          m.mergeGroupId = null;
        }
        await repo.save(removedMembers);
      }
    }

    // If any selected target belongs to another merge group, unify those groups
    const otherGroupIds = Array.from(
      new Set(
        targets
          .map((t) => t.mergeGroupId)
          .filter((g): g is string => Boolean(g) && g !== groupId),
      ),
    );

    const toUpdate = new Map<number, Year>();
    year.mergeGroupId = groupId;
    toUpdate.set(year.id, year);

    for (const target of targets) {
      target.mergeGroupId = groupId;
      toUpdate.set(target.id, target);
    }

    if (otherGroupIds.length > 0) {
      const otherMembers = await repo.find({
        where: { mergeGroupId: In(otherGroupIds) },
      });
      for (const member of otherMembers) {
        member.mergeGroupId = groupId;
        toUpdate.set(member.id, member);
      }
    }

    await repo.save(Array.from(toUpdate.values()));
    await this.cleanupSingletonGroup(manager, groupId);
  }

  async create(createYearDto: CreateYearDto) {
    const { mergedYearIds, ...scalarFields } = createYearDto;
    const savedId = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Year);
      const year = repo.create(scalarFields);
      const saved = await repo.save(year);
      if (mergedYearIds && mergedYearIds.length > 0) {
        await this.applyMergedYears(manager, saved, mergedYearIds);
      }
      return saved.id;
    });
    return this.findOne(savedId);
  }

  async findAll() {
    const years = await this.yearRepository.find({
      relations: { semesters: true, subjects: true },
      order: { id: 'ASC' },
    });
    return this.attachMergedYearsToList(years);
  }

  async findOne(id: number) {
    const year = await this.yearRepository.findOne({
      where: { id },
      relations: {
        semesters: true,
        subjects: { courses: true, tds: true, tps: true },
      },
    });
    if (!year) {
      throw new NotFoundException(
        this.i18n.translate('errors.year.not_found', {
          lang: this.currentLang,
        }),
      );
    }
    year.mergedYears = await getMergedYearSummaries(this.dataSource, year);
    return year;
  }

  async update(id: number, updateYearDto: UpdateYearDto) {
    const { mergedYearIds, ...scalarFields } = updateYearDto;

    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Year);
      const year = await repo.findOne({ where: { id } });
      if (!year) {
        throw new NotFoundException(
          this.i18n.translate('errors.year.not_found', {
            lang: this.currentLang,
          }),
        );
      }

      if (scalarFields.name !== undefined) year.name = scalarFields.name;
      if (scalarFields.isDemo !== undefined) year.isDemo = scalarFields.isDemo;
      if (scalarFields.isResidanat !== undefined) year.isResidanat = scalarFields.isResidanat;

      if (mergedYearIds !== undefined) {
        await repo.save(year);
        await this.applyMergedYears(manager, year, mergedYearIds);
      } else {
        await repo.save(year);
      }
    });

    return this.findOne(id);
  }

  async remove(id: number) {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Year);
      const year = await repo.findOne({ where: { id } });
      if (!year) {
        throw new NotFoundException(
          this.i18n.translate('errors.year.not_found', {
            lang: this.currentLang,
          }),
        );
      }
      const oldGroupId = year.mergeGroupId;
      const removed = await repo.remove(year);
      await this.cleanupSingletonGroup(manager, oldGroupId);
      return removed;
    });
  }

  async getDemoYears() {
    const years = await this.yearRepository.find({
      where: { isDemo: true },
      order: { id: 'ASC' },
    });
    return this.attachMergedYearsToList(years);
  }
}
