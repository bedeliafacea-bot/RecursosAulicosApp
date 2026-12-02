CREATE TABLE IF NOT EXISTS public.mercado_manual (
    id TEXT PRIMARY KEY,
    fecha DATE NOT NULL,
    hora TEXT NOT NULL,
    operacion TEXT NOT NULL,
    estado TEXT NOT NULL,
    monto NUMERIC(12,2) NOT NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT mercado_manual_operacion_unica UNIQUE (fecha, hora, operacion)
);

CREATE INDEX IF NOT EXISTS idx_mercado_manual_fecha_hora
    ON public.mercado_manual (fecha, hora);

ALTER TABLE public.mercado_manual ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin y Secretario gestionan mercado manual"
    ON public.mercado_manual;
CREATE POLICY "Admin y Secretario gestionan mercado manual"
    ON public.mercado_manual FOR ALL
    TO authenticated
    USING (public.current_user_role() IN ('admin', 'secretario'))
    WITH CHECK (public.current_user_role() IN ('admin', 'secretario'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.mercado_manual TO authenticated;
