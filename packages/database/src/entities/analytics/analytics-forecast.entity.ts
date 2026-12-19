import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsForecastScenario, AnalyticsForecastStatus } from '../../enums/database.enums';

@Entity('analytics_forecasts')
@Index('uq_analytics_forecasts_key', ['workspaceId', 'forecastKey'], { unique: true })
@Index('idx_analytics_forecasts_metric', ['workspaceId', 'metricKey', 'scenario', 'generatedAt'])
export class AnalyticsForecast extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'forecast_key', type: 'varchar', length: 180 }) forecastKey!: string;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ name: 'metric_key', type: 'varchar', length: 80 }) metricKey!: string;
  @Column({ type: 'enum', enum: AnalyticsForecastScenario, enumName: 'analytics_forecast_scenario_enum' }) scenario!: AnalyticsForecastScenario;
  @Column({ name: 'horizon_days', type: 'integer' }) horizonDays!: number;
  @Column({ type: 'numeric', precision: 24, scale: 6, default: '0' }) value!: string;
  @Column({ name: 'lower_bound', type: 'numeric', precision: 24, scale: 6, default: '0' }) lowerBound!: string;
  @Column({ name: 'upper_bound', type: 'numeric', precision: 24, scale: 6, default: '0' }) upperBound!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) assumptions!: Record<string, unknown>;
  @Column({ type: 'enum', enum: AnalyticsForecastStatus, enumName: 'analytics_forecast_status_enum', default: AnalyticsForecastStatus.ACTIVE }) status!: AnalyticsForecastStatus;
  @Column({ name: 'generated_at', type: 'timestamptz', default: () => 'now()' }) generatedAt!: Date;
  @Column({ name: 'actual_value', type: 'numeric', precision: 24, scale: 6, nullable: true }) actualValue!: string | null;
  @Column({ name: 'outcome_recorded_at', type: 'timestamptz', nullable: true }) outcomeRecordedAt!: Date | null;
}
