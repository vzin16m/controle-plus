package domain

import "time"

type Usuario struct {
	ID            string    `json:"id"`
	Nome          string    `json:"nome"`
	Email         string    `json:"email"`
	SenhaHash     string    `json:"-"`
	RendaMensal   float64   `json:"renda_mensal"`
	DinheiroTotal float64   `json:"dinheiro_total"`
	CriadoEm      time.Time `json:"criado_em"`
}

type Gasto struct {
	ID             string    `json:"id"`
	UsuarioID      string    `json:"usuario_id"`
	ProdutoServico string    `json:"produto_servico"`
	Valor          float64   `json:"valor"`
	DataCompra     string    `json:"data_compra"` // Formato YYYY-MM-DD
	Observacao     string    `json:"observacao"`
	Categoria      string    `json:"categoria"`
	FormaPagamento string    `json:"forma_pagamento"`
	CriadoEm       time.Time `json:"criado_em"`
}

type Conta struct {
	ID             string    `json:"id"`
	UsuarioID      string    `json:"usuario_id"`
	Nome           string    `json:"nome"`
	Valor          float64   `json:"valor"`
	DataVencimento string    `json:"data_vencimento"` // Formato YYYY-MM-DD
	Observacao     string    `json:"observacao"`
	Recorrente     bool      `json:"recorrente"`
	Frequencia     string    `json:"frequencia"` // mensal, semanal, diaria
	Paga           bool      `json:"paga"`
	Status         string    `json:"status"` // Calculado: Em breve, Próxima, Futura, Vencida
	CriadoEm       time.Time `json:"criado_em"`
}

type DashboardResumo struct {
	RendaMensal            float64 `json:"renda_mensal"`
	DinheiroTotal          float64 `json:"dinheiro_total"`
	GastosNoMes            float64 `json:"gastos_no_mes"`
	Economia               float64 `json:"economia"`
	PercentualEconomizado  float64 `json:"percentual_economizado"`
	PercentualComprometido float64 `json:"percentual_comprometido"`
	ContasProximas14Dias   int     `json:"contas_proximas_14_dias"`
}

type CategoriaResumo struct {
	Categoria  string  `json:"categoria"`
	Total      float64 `json:"total"`
	Percentual float64 `json:"percentual"`
}

type RelatorioResponse struct {
	TotalGasto     float64           `json:"total_gasto"`
	Economia       float64           `json:"economia"`
	MaiorCategoria string            `json:"maior_categoria"`
	PorCategoria   []CategoriaResumo `json:"por_categoria"`
}
