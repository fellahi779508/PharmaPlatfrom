import { RedeemCode } from 'src/redeem_code/entities/redeem_code.entity';
import { Semester } from 'src/semester/entities/semester.entity';
import { Subject } from 'src/subject/entities/subject.entity';
import { User } from 'src/user/entities/user.entity';
import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';

export type MergedYearSummary = {
  id: number;
  name: string;
  isDemo?: boolean;
  isResidanat?: boolean;
};

@Entity('year')
export class Year {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ default: false, nullable: true })
  isDemo: boolean;

  @Column({ default: false, nullable: true })
  isResidanat: boolean;

  @Column({ type: 'varchar', nullable: true, default: null })
  mergeGroupId: string | null;

  @OneToMany(() => User, (user) => user.demoYear, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  users: User[];

  @OneToMany(() => Semester, (semester) => semester.year)
  semesters: Semester[];

  @OneToMany(() => Subject, (subject) => subject.year)
  subjects: Subject[];

  @OneToMany(() => RedeemCode, (redeemCode) => redeemCode.year)
  redeemCodes: RedeemCode[];

  /** Populated in service responses with all other years sharing mergeGroupId. */
  mergedYears?: MergedYearSummary[];
}
