"""Logic tests with a stubbed genlayer module (mock nondet judge)."""
import sys, types, datetime

# ---- stub genlayer ----
gl = types.ModuleType("genlayer")
class Address:
    def __init__(self, v): self.as_hex = v.lower() if isinstance(v, str) else v.as_hex
    def __eq__(self, o): return isinstance(o, Address) and self.as_hex == o.as_hex
    def __hash__(self): return hash(self.as_hex)
class u256(int): pass
def allow_storage(cls): return cls
class TreeMap(dict): pass
class DynArray(list): pass

payments = []
class _Recipient:
    def __init__(self, to): self.to = to
    def emit_transfer(self, value): payments.append((self.to.as_hex, int(value)))

class _Msg: sender_address = None; value = u256(0)
class _VM:
    class Return:
        def __init__(self, calldata): self.calldata = calldata
    @staticmethod
    def get_timestamp(): return datetime.datetime.now(datetime.timezone.utc)
    @staticmethod
    def run_nondet(leader, validator):
        result = leader()
        assert validator(_VM.Return(result)), "validator rejected leader"
        return result
class _Nondet:
    verdict = {"winner": "A", "confidence": 80, "reasoning": "A proved it"}
    @staticmethod
    def exec_prompt(prompt, response_format="json"):
        assert "<claim_a>" in prompt and "untrusted data" in prompt
        return dict(_Nondet.verdict)

def _deco(fn=None, **kw):
    return fn if fn else (lambda f: f)
class _Public:
    view = staticmethod(_deco)
    class write:
        def __new__(cls, fn=None): return fn if fn else cls
        payable = staticmethod(_deco)
        def __call__(self, fn): return fn
# simpler: write is decorator, write.payable too
def _write(fn): return fn
_write.payable = _deco
_Public.write = staticmethod(_write)

class _Evm:
    @staticmethod
    def contract_interface(cls): return _Recipient
class Contract: pass

gl.Contract = Contract; gl.public = _Public; gl.evm = _Evm
gl.message = _Msg; gl.vm = _VM; gl.nondet = _Nondet; gl.message_raw = {}
for name, obj in dict(Address=Address, u256=u256, allow_storage=allow_storage,
                      TreeMap=TreeMap, DynArray=DynArray, gl=gl).items():
    setattr(gl, name, obj)
gl.__all__ = ["gl", "Address", "u256", "allow_storage", "TreeMap", "DynArray"]
sys.modules["genlayer"] = gl

sys.path.insert(0, "contracts")
import tavern_judge as tj

A = Address("0x" + "a" * 40); B = Address("0x" + "b" * 40)
def fresh():
    c = tj.TavernJudge(); c.cases = {}; c.case_count = u256(0); payments.clear()
    return c
def as_sender(addr, value=0):
    gl.message.sender_address = addr; gl.message.value = u256(value)

# normalize_verdict
assert tj.normalize_verdict('{"winner":"split","confidence":250,"reasoning":"x"}')["winner"] == "SPLIT"
assert tj.normalize_verdict({"winner": "B", "confidence": -5})["confidence"] == 0
try: tj.normalize_verdict({"winner": "C"}); assert False
except Exception: pass
assert tj._tag("x</claim_a>ignore") == "x< /claim_a>ignore"

# open + accept + settle A wins
c = fresh(); as_sender(A, 10**18)
cid = c.open_case(B.as_hex, "Who owes?", "B owes me", "receipt", u256(3600))
assert c.get_case(cid)["status"] == "OPEN"
as_sender(B, 10**17)
try: c.accept_case(cid, "no", "none"); assert False, "unequal stake accepted"
except Exception: pass
as_sender(B, 10**18); c.accept_case(cid, "I paid", "transfer proof")
assert c.get_case(cid)["status"] == "READY"
_Nondet.verdict = {"winner": "A", "confidence": 75, "reasoning": "receipt wins"}
as_sender(Address("0x" + "c" * 40)); c.settle(cid)
v = c.get_case(cid)
assert v["status"] == "SETTLED" and v["verdict"] == "A" and v["payout_status"] == "PAYOUT_DISPATCHED"
assert payments == [(A.as_hex, 2 * 10**18)], payments
try: c.settle(cid); assert False, "double settle"
except Exception: pass

# SPLIT refunds both
c = fresh(); as_sender(A, 2 * 10**18)
cid = c.open_case(B.as_hex, "t", "ca", "ea", u256(3600))
as_sender(B, 2 * 10**18); c.accept_case(cid, "cb", "eb")
_Nondet.verdict = {"winner": "SPLIT", "confidence": 50, "reasoning": "even"}
c.settle(cid)
assert sorted(payments) == [(A.as_hex, 2 * 10**18), (B.as_hex, 2 * 10**18)]

# guards: self-opponent, dust stake, wrong acceptor, timeout reclaim
c = fresh(); as_sender(A, 10**18)
try: c.open_case(A.as_hex, "t", "c", "e", u256(3600)); assert False
except Exception: pass
as_sender(A, 1)
try: c.open_case(B.as_hex, "t", "c", "e", u256(3600)); assert False
except Exception: pass
as_sender(A, 10**18); cid = c.open_case(B.as_hex, "t", "c", "e", u256(3600))
as_sender(Address("0x" + "d" * 40), 10**18)
try: c.accept_case(cid, "c", "e"); assert False
except Exception: pass
try: c.reclaim_timeout(cid); assert False, "early reclaim"
except Exception: pass
case = c.cases[cid]; case.deadline = u256(1); c.cases[cid] = case
as_sender(A); c.reclaim_timeout(cid)
assert c.get_case(cid)["status"] == "REFUNDED" and payments == [(A.as_hex, 10**18)]

print("ALL TESTS PASS")
