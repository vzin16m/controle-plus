CREATE TABLE IF NOT EXISTS usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(120) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    senha_hash TEXT NOT NULL,
    renda_mensal NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    dinheiro_total NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gastos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    produto_servico VARCHAR(150) NOT NULL,
    valor NUMERIC(12, 2) NOT NULL CHECK (valor > 0),
    data_compra DATE NOT NULL,
    observacao TEXT,
    categoria VARCHAR(50) NOT NULL,
    forma_pagamento VARCHAR(50) NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    nome VARCHAR(150) NOT NULL,
    valor NUMERIC(12, 2) NOT NULL CHECK (valor > 0),
    data_vencimento DATE NOT NULL,
    observacao TEXT,
    recorrente BOOLEAN NOT NULL DEFAULT FALSE,
    frequencia VARCHAR(20) NOT NULL DEFAULT 'mensal',
    paga BOOLEAN NOT NULL DEFAULT FALSE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
