-- ============================================================================
-- Seed 0001: Planos Iniciais da Plataforma (Spec v1.0 §12.2)
-- ============================================================================

INSERT INTO public.subscription_plans (code, name, max_candidates, monthly_ai_budget_usd, features_json)
VALUES
(
    'free',
    'Gratuito — Inclusão Profissional',
    1,
    0.00,
    '{"deterministic_engine": true, "templates": ["executivo", "moderno", "compacto", "operacional", "primeiro-emprego"], "monthly_analyses_limit": 10, "ai_enabled": false}'::jsonb
),
(
    'pro_b2c',
    'Profissional (B2C)',
    1,
    1.50,
    '{"deterministic_engine": true, "templates": ["executivo", "moderno", "compacto", "operacional", "primeiro-emprego"], "monthly_analyses_limit": 200, "ai_enabled": true, "interview_prep": true}'::jsonb
),
(
    'agency_b2b',
    'Consultorias e Agências (B2B)',
    50,
    15.00,
    '{"deterministic_engine": true, "templates": ["executivo", "moderno", "compacto", "operacional", "primeiro-emprego", "whitelabel"], "multi_consultant": true, "white_label": true, "audit_reports": true, "ai_enabled": true}'::jsonb
),
(
    'institutional',
    'Institucional (Escolas, Universidades e ONGs)',
    250,
    10.00,
    '{"deterministic_engine": true, "templates": ["executivo", "moderno", "compacto", "operacional", "primeiro-emprego"], "sponsored_accounts": true, "inclusion_dashboard": true, "ai_enabled": true}'::jsonb
)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    max_candidates = EXCLUDED.max_candidates,
    monthly_ai_budget_usd = EXCLUDED.monthly_ai_budget_usd,
    features_json = EXCLUDED.features_json;
