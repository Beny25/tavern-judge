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
    c = tj.TavernJudge(); c.cases = {}; c.case_count = u256(0); c.last_casual_at = {}; payments.clear()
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

# ---- public challenge ----
ZERO = "0x" + "0" * 40
C = Address("0x" + "c" * 40); D = Address("0x" + "d" * 40)
c = fresh(); as_sender(A, 10**18)
cid = c.open_case(ZERO, "Open challenge", "anyone?", "proof", u256(3600))
v = c.get_case(cid)
assert v["status"] == "OPEN" and v["party_b"] == ZERO and v["is_public"] is True
# A cannot accept own public challenge
as_sender(A, 10**18)
try: c.accept_case(cid, "me", "me"); assert False, "A accepted own challenge"
except Exception: pass
# unequal stake from stranger reverts, B not seated
as_sender(C, 10**17)
try: c.accept_case(cid, "cb", "eb"); assert False, "unequal public stake"
except Exception: pass
assert c.get_case(cid)["party_b"] == ZERO
# stranger evidence before seating reverts; A evidence update works
as_sender(C)
try: c.submit_evidence(cid, "sneak"); assert False, "stranger evidence"
except Exception: pass
as_sender(A); c.submit_evidence(cid, "more proof")
assert c.get_case(cid)["evidence_a"] == "more proof"
# first stranger accepts -> seated as B
as_sender(C, 10**18); c.accept_case(cid, "challenge accepted", "counter proof")
v = c.get_case(cid)
assert v["status"] == "READY" and v["party_b"] == C.as_hex and v["is_public"] is True
# second accept reverts, first B unchanged
as_sender(D, 10**18)
try: c.accept_case(cid, "too late", "x"); assert False, "second accept"
except Exception: pass
assert c.get_case(cid)["party_b"] == C.as_hex
# seated B evidence update works
as_sender(C); c.submit_evidence(cid, "final proof")
assert c.get_case(cid)["evidence_b"] == "final proof"
# settle public case: B wins pot
_Nondet.verdict = {"winner": "B", "confidence": 60, "reasoning": "challenger proved it"}
as_sender(D); c.settle(cid)
assert c.get_case(cid)["verdict"] == "B" and payments == [(C.as_hex, 2 * 10**18)], payments

# public no-accept -> reclaim after deadline; named is_public false
c = fresh(); as_sender(A, 10**18)
cid = c.open_case(ZERO, "t", "c", "e", u256(3600))
try: c.reclaim_timeout(cid); assert False, "early public reclaim"
except Exception: pass
case = c.cases[cid]; case.deadline = u256(1); c.cases[cid] = case
as_sender(A); c.reclaim_timeout(cid)
assert c.get_case(cid)["status"] == "REFUNDED" and payments == [(A.as_hex, 10**18)]
c = fresh(); as_sender(A, 10**18)
cid = c.open_case(B.as_hex, "t", "c", "e", u256(3600))
assert c.get_case(cid)["is_public"] is False

# ---- casual mode (no stake, no escrow, no payout) ----
c = fresh(); as_sender(A, 0)
cid = c.open_casual_case(ZERO, "Latihan: siapa benar?", "Saya sudah bayar, ada struk", "struk pembayaran", u256(3600))
v = c.get_case(cid)
assert v["status"] == "OPEN" and v["is_casual"] is True and v["is_public"] is True and v["stake"] == "0"
# cooldown: second casual open by same wallet reverts
as_sender(A, 0)
try: c.open_casual_case(B.as_hex, "t", "c", "e", u256(3600)); assert False, "casual cooldown"
except Exception: pass
# A cannot accept own casual; staking on casual accept reverts, B not seated
try: c.accept_case(cid, "me", "me"); assert False, "A accepted own casual"
except Exception: pass
as_sender(C, 10**18)
try: c.accept_case(cid, "cb", "eb"); assert False, "stake on casual accept"
except Exception: pass
assert c.get_case(cid)["party_b"] == ZERO
# accept with zero value seats B; settle verdict, zero payments
as_sender(C, 0); c.accept_case(cid, "Belum terima", "tidak ada dana masuk")
assert c.get_case(cid)["status"] == "READY"
_Nondet.verdict = {"winner": "A", "confidence": 87, "reasoning": "struk mengalahkan bantahan"}
as_sender(D, 0); c.settle(cid)
v = c.get_case(cid)
assert v["status"] == "SETTLED" and v["verdict"] == "A" and v["payout_status"] == "NO_PAYOUT_CASUAL"
assert payments == [], payments
# named casual + expiry (no refund path)
c = fresh(); as_sender(A, 0)
cid = c.open_casual_case(B.as_hex, "t", "c", "e", u256(3600))
assert c.get_case(cid)["is_casual"] is True and c.get_case(cid)["is_public"] is False
as_sender(D, 0)
try: c.accept_case(cid, "c", "e"); assert False, "wrong casual acceptor"
except Exception: pass
case = c.cases[cid]; case.deadline = u256(1); c.cases[cid] = case
as_sender(A, 0); c.reclaim_timeout(cid)
v = c.get_case(cid)
assert v["status"] == "EXPIRED" and v["payout_status"] == "NO_PAYOUT_CASUAL" and payments == []
# staked cases report is_casual false
c = fresh(); as_sender(A, 10**18)
cid = c.open_case(B.as_hex, "t", "c", "e", u256(3600))
assert c.get_case(cid)["is_casual"] is False

print("ALL TESTS PASS")
