package main

import (
	"context"
	"log"
	"net/http"
	"os"

	"github.com/go-chi/chi/v5"
	chiMiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/joho/godotenv"

	"github.com/vzin16m/controle-plus/internal/config"
	"github.com/vzin16m/controle-plus/internal/handler"
	"github.com/vzin16m/controle-plus/internal/middleware"
	"github.com/vzin16m/controle-plus/internal/repository"
)

func main() {
	_ = godotenv.Load()
	ctx := context.Background()

	pool, err := config.NewPostgresPool(ctx)
	if err != nil {
		log.Fatalf("Falha ao iniciar banco: %v", err)
	}
	defer pool.Close()

	// Repositórios
	usuarioRepo := repository.NewUsuarioRepository(pool)
	gastoRepo := repository.NewGastoRepository(pool)
	contaRepo := repository.NewContaRepository(pool)

	// Handlers
	authHandler := handler.NewAuthHandler(usuarioRepo)
	gastoHandler := handler.NewGastoHandler(gastoRepo)
	contaHandler := handler.NewContaHandler(contaRepo)
	dashHandler := handler.NewDashboardHandler(usuarioRepo, gastoRepo, contaRepo)

	// Roteador go-chi
	r := chi.NewRouter()
	r.Use(chiMiddleware.Logger)
	r.Use(chiMiddleware.Recoverer)
r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   []string{"*"},
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type"},
		AllowCredentials: false,
	}))

	// ... suas rotas /api/... aqui ...


	// Rotas Públicas
	r.Post("/api/auth/registrar", authHandler.Registrar)
	r.Post("/api/auth/login", authHandler.Login)

	// Rotas Protegidas (JWT)
	r.Group(func(r chi.Router) {
		r.Use(middleware.AuthMiddleware)

		// Perfil e Usuário
		r.Get("/api/perfil", authHandler.Perfil)
		r.Put("/api/perfil", authHandler.AtualizarPerfil)

		// Dashboard e Relatórios
		r.Get("/api/dashboard", dashHandler.VisaoGeral)
		r.Get("/api/relatorios", dashHandler.Relatorios)

		// Gastos
		r.Route("/api/gastos", func(r chi.Router) {
			r.Get("/", gastoHandler.Listar)
			r.Post("/", gastoHandler.Criar)
			r.Put("/{id}", gastoHandler.Atualizar)
			r.Delete("/{id}", gastoHandler.Excluir)
		})

		// Contas
		r.Route("/api/contas", func(r chi.Router) {
			r.Get("/", contaHandler.Listar)
			r.Post("/", contaHandler.Criar)
			r.Put("/{id}", contaHandler.Atualizar)
			r.Delete("/{id}", contaHandler.Excluir)
		})
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("Servidor Controle+ rodando na porta :%s", port)
// Servir arquivos estáticos do Frontend
	// Servir o Frontend na raiz (http://10.0.0.101:8080/)
	fs := http.FileServer(http.Dir("./frontend"))
	r.Handle("/*", fs)
	if err := http.ListenAndServe(":"+port, r); err != nil {
		log.Fatal(err)
	}
}
