import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString } from 'class-validator';

export class CreateYearDto {
  @IsString()
  name: string;

  @IsBoolean()
  @IsOptional()
  isDemo?: boolean;

  @IsBoolean()
  @IsOptional()
  isResidanat?: boolean;

  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  @IsOptional()
  mergedYearIds?: number[];
}
