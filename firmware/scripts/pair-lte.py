import secrets, serial, socket, ssl, sys, time
from serial.tools import list_ports
def field(data):
    return len(data).to_bytes(2,'big')+data
def check(secret):
    host=sys.argv[1]
    msg=field(b'MQTT')+b'\x04\xc2\x00\x1e'+field(b'vscheck'+secrets.token_hex(4).encode())+field(b'car-v945-001')+field(secret)
    size=bytes([len(msg)]) if len(msg)<128 else bytes([128+(len(msg)%128),len(msg)//128])
    with socket.create_connection((host,8883),10) as raw:
        with ssl.create_default_context().wrap_socket(raw,server_hostname=host) as s:
            s.sendall(b'\x10'+size+msg)
            data=s.makefile('rb').read(4)
            if data==b'\x20\x02\x00\x00':
                s.sendall(b'\xe0\x00')
                return True
            return False
def pair(key):
    if not any(p.device==sys.argv[2] and p.serial_number==sys.argv[3] for p in list_ports.comports()):return 3
    with serial.Serial(sys.argv[2],115200,timeout=.4) as p:
        end=time.monotonic()+45
        sent=False
        while time.monotonic()<end:
            if not sent:p.write(b'hello\nstatus\n')
            time.sleep(.65)
            a=p.read_all()
            if b'MQTT SAVED' in a:return 0
            if b'ONLINE |' in a:return 5
            if b'MQTT REJECTED' in a:return 3
            if not sent and b'VOLVOSMART LTE 1' in a and b'DISARMED' in a:
                p.write(b'mqtt-pass '+key+b'\n')
                sent=True
    return 3
key=sys.stdin.buffer.readline().rstrip(b'\r\n')
try:
    if not check(key):sys.exit(2)
except Exception:sys.exit(4)
try:sys.exit(pair(key))
except Exception:sys.exit(3)
