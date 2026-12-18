"""Create a disposable Afang build using the normal cultivation compiler."""
import journey
import sword_cultivation as cultivation


def preview_build():
    state = journey.default_journey()
    cultivation.initialize(state, journey.new_bead)
    state[cultivation.KEY].update(
        confirmed=True,
        victories=3,
        slots=list(cultivation.SKILLS),
    )
    return journey.compile_journey(state)
