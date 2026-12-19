package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/signal"
	"time"

	"gleam/internal/webui"
)

// This command deliberately never calls buildRuntime. A private run has
// no access to configured tools, model clients, persisted tasks or updates.
func cmdFinanceLocal(args []string) error {
	parentPipe := len(args) == 1 && args[0] == "--parent-stdin"
	if len(args) != 0 && !parentPipe {
		return errors.New("请运行 gleam finance-local，在本机页面选择CSV 或 XLSX，无需路径或模型参数")
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return errors.New("无法启动本机财务工作台，请检查本机回环监听权限")
	}
	addr := listener.Addr().String()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	// Only the desktop launcher owns this pipe. EOF also covers an abrupt parent exit.
	if parentPipe {
		go func() {
			_, _ = io.Copy(io.Discard, os.Stdin)
			stop()
		}()
	}
	srv := &http.Server{Addr: addr, Handler: webui.LocalFinanceHandler(addr), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 30 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10}
	go func() { <-ctx.Done(); _ = srv.Close() }()
	fmt.Printf("Gleam 本机对账  http://%s/  ·  Ctrl+C 退出\n", addr)
	if err := srv.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return errors.New("本机财务工作台已停止，请重新启动")
	}
	return nil
}
