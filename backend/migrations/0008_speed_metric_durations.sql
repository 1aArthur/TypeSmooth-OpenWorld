-- Mantém o contrato persistido alinhado às durações disponíveis no Teste de Velocidade.
ALTER TABLE speed_metrics
    DROP CONSTRAINT IF EXISTS speed_metrics_duration_sec_check;

ALTER TABLE speed_metrics
    ADD CONSTRAINT speed_metrics_duration_sec_check
    CHECK (duration_sec IN (15, 30, 60, 120, 180, 300));
