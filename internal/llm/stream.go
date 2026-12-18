package llm

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"
)

var (
	StreamTTFBTimeout  = 30 * time.Second
	StreamStallTimeout = 15 * time.Second
)

var (
	ErrStreamTTFB  = errors.New("llm: 流式响应首字节超时（TTFB）")
	ErrStreamStall = errors.New("llm: 流式响应长时间无数据（块间超时）")
)

func IsStreamTimeout(err error) bool {
	return errors.Is(err, ErrStreamTTFB) || errors.Is(err, ErrStreamStall)
}

type streamState int

const (
	streamMore         streamState = iota
	streamUsagePending             // Chat may send usage after finish_reason.
	streamDone
)

func streamJSON[T any](ctx context.Context, rc io.Reader, protocol string, handle func(T) (streamState, error)) error {
	frame := 0
	complete := false
	var eventErr error
	reason := "read"
	err := scanStream(ctx, rc, func(line string) bool {
		raw, ok := strings.CutPrefix(line, "data:")
		data := strings.TrimSpace(raw)
		if !ok || data == "" {
			return true
		}
		frame++
		if protocol == "chat" && data == "[DONE]" {
			complete = true
			return false
		}
		var ev T
		if !utf8.ValidString(data) || json.Unmarshal([]byte(data), &ev) != nil {
			reason = "invalid_json"
			eventErr = fmt.Errorf("%w: 第 %d 帧 JSON 无效，请检查接口协议和代理设置", ErrInvalidResponse, frame)
			return false
		}
		state, err := handle(ev)
		if err != nil {
			reason, eventErr = "provider", err
			return false
		}
		if state != streamMore {
			complete = true
		}
		return state != streamDone
	})
	switch {
	case eventErr != nil:
		err = eventErr
	case ctx.Err() != nil:
		return ctx.Err()
	case errors.Is(err, ErrStreamTTFB):
		reason = "ttfb_timeout"
	case errors.Is(err, ErrStreamStall):
		reason = "stall_timeout"
	case err == nil && !complete:
		reason = "missing_end"
		err = fmt.Errorf("流式响应不完整，未收到结束标记，请检查连接后重试：%w", io.ErrUnexpectedEOF)
	case err == nil:
		return nil
	}
	diagnosticID := rand.Text()
	slog.Warn("llm.stream.failed", "diagnostic_id", diagnosticID, "protocol", protocol, "frame", frame, "reason", reason)
	return fmt.Errorf("llm: %s 流式响应（已读 %d 帧，诊断编号 %s）：%w", protocol, frame, diagnosticID, err)
}

func checkStopReason(reason string) error {
	switch reason {
	case "max_tokens", "length", "model_context_window_exceeded":
		return fmt.Errorf("%w（%s），请缩短输入或调高输出上限", ErrTruncated, reason)
	case "content_filter":
		return fmt.Errorf("%w（%s），请检查输入", ErrFiltered, reason)
	}
	return nil
}

func scanStream(ctx context.Context, rc io.Reader, onLine func(line string) bool) error {
	type lineMsg struct {
		line string
		err  error
	}
	lines := make(chan lineMsg)
	done := make(chan struct{})
	defer close(done)
	go func() {
		defer close(lines)
		scanner := bufio.NewScanner(rc)
		scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
		for scanner.Scan() {
			select {
			case lines <- lineMsg{line: scanner.Text()}:
			case <-ctx.Done():
				return
			case <-done:
				return
			}
		}
		if err := scanner.Err(); err != nil {
			select {
			case lines <- lineMsg{err: err}:
			case <-ctx.Done():
			case <-done:
			}
		}
	}()

	wait := StreamTTFBTimeout
	if wait <= 0 {
		wait = 30 * time.Second
	}
	timer := time.NewTimer(wait)
	defer timer.Stop()
	first := true

	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-timer.C:
			if first {
				return ErrStreamTTFB
			}
			return ErrStreamStall
		case m, ok := <-lines:
			if !ok {
				return ctx.Err()
			}
			if m.err != nil {
				return fmt.Errorf("llm: 流式读取中断: %w", m.err)
			}
			first = false
			if !timer.Stop() {
				select {
				case <-timer.C:
				default:
				}
			}
			stall := StreamStallTimeout
			if stall <= 0 {
				stall = 15 * time.Second
			}
			timer.Reset(stall)
			if onLine != nil && !onLine(m.line) {
				return nil
			}
		}
	}
}
