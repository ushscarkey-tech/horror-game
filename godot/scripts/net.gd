class_name Net
extends Node
## 웹 서버(server.js)와 같은 WebSocket JSON 메시지로 이야기한다. 웹 브라우저 사람과 같은 방에 들어간다.

signal message(m: Dictionary)
signal opened
signal closed

var ws := WebSocketPeer.new()
var url := ""
var state := WebSocketPeer.STATE_CLOSED
var token := ""
var code := ""
var my_id := ""
var rtt := 0.0
var _rtt_t := 0.0
var _queue: Array = []
var _retry := 0
var _retry_t := -1.0
var closed_by_user := false

func connect_to(u: String) -> void:
	url = u
	closed_by_user = false
	_open()

func _open() -> void:
	ws = WebSocketPeer.new()
	ws.inbound_buffer_size = 1 << 20
	ws.outbound_buffer_size = 1 << 18
	var tls: TLSOptions = null
	if url.begins_with("wss://"):
		tls = TLSOptions.client()
	var err := ws.connect_to_url(url, tls)
	if err != OK:
		push_warning("connect failed %s" % err)
	state = WebSocketPeer.STATE_CONNECTING

func close() -> void:
	closed_by_user = true
	ws.close()

func is_open() -> bool:
	return ws.get_ready_state() == WebSocketPeer.STATE_OPEN

func send(m: Dictionary) -> void:
	if is_open():
		ws.send_text(JSON.stringify(m))
	elif m.get("t") != "pos" and m.get("t") != "rtt":
		_queue.append(m)

func _process(dt: float) -> void:
	if _retry_t > 0.0:
		_retry_t -= dt
		if _retry_t <= 0.0:
			_open()
		return
	ws.poll()
	var s := ws.get_ready_state()
	if s != state:
		var prev := state
		state = s
		if s == WebSocketPeer.STATE_OPEN:
			_retry = 0
			if token != "":
				send({"t": "resume", "token": token})
			for m in _queue:
				send(m)
			_queue.clear()
			opened.emit()
		elif s == WebSocketPeer.STATE_CLOSED and prev != WebSocketPeer.STATE_CLOSED:
			closed.emit()
			if not closed_by_user and url != "":
				_retry_t = minf(5.0, 0.5 * pow(2.0, _retry))
				_retry += 1
	if s == WebSocketPeer.STATE_OPEN:
		while ws.get_available_packet_count() > 0:
			var txt := ws.get_packet().get_string_from_utf8()
			var m = JSON.parse_string(txt)
			if typeof(m) != TYPE_DICTIONARY:
				continue
			match m.get("t"):
				"rtt":
					rtt = Time.get_ticks_msec() - float(m["c"])
					continue
				"joined":
					token = m["token"]
					code = m["code"]
					my_id = m["id"]
				"left":
					token = ""
					code = ""
				"error":
					if m.get("code") == "resume_failed":
						token = ""
			message.emit(m)
		_rtt_t -= dt
		if _rtt_t <= 0.0:
			_rtt_t = 2.0
			send({"t": "rtt", "c": Time.get_ticks_msec()})
