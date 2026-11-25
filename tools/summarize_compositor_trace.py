"""Summarize headful Chrome frame traces from the isolated fire-ridge benchmark."""

import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
from statistics import median


def distribution(values):
    result = sorted(values)
    if not result:
        raise ValueError('No samples for the requested metric.')
    return {
        'samples': len(result),
        'median_ms': round(median(result) / 1000, 3),
        'p95_ms': round(result[math.ceil(len(result) * .95) - 1] / 1000, 3),
        'max_ms': round(result[-1] / 1000, 3),
    }


def summarize(path):
    trace = json.loads(path.read_bytes())
    events = trace['traceEvents']
    metadata = trace.get('metadata', {})
    markers = {}
    for event in events:
        if event['name'] in ('daoblade-compositor-start', 'daoblade-compositor-end'):
            if event['name'] in markers:
                raise ValueError('Duplicate benchmark markers.')
            markers[event['name']] = event
    start = markers.get('daoblade-compositor-start')
    end = markers.get('daoblade-compositor-end')
    if (not start or not end or start['pid'] != end['pid']
            or not 29_900_000 <= end['ts'] - start['ts'] <= 30_100_000):
        raise ValueError('Incomplete 30-second benchmark in one renderer.')

    low, high, page = start['ts'], end['ts'], start['pid']
    frame_starts = {}
    page_frames = defaultdict(dict)
    statuses = defaultdict(Counter)
    viz_tracks = defaultdict(set)
    draw_durations = {}
    for event in events:
        name, stamp, pid = event['name'], event['ts'], event['pid']
        phase = event['ph']
        if name == 'PipelineReporter' and pid == page:
            key = (event['tid'], event['id2']['local'])
            if phase == 'b':
                frame_starts[key] = event['args']['frame_reporter']
            elif phase == 'e':
                frame = frame_starts.pop(key, None)
                if frame and frame['has_main_animation'] and low <= stamp <= high:
                    layer = frame['layer_tree_host_id']
                    statuses[layer][frame['state']] += 1
                    if frame['state'] == 'STATE_PRESENTED_ALL':
                        page_frames[layer][stamp] = frame['display_trace_id']
        elif low <= stamp <= high and name == 'Display::FrameDisplayed' and phase == 'I':
            viz_tracks[(pid, event['tid'])].add(stamp)
        elif low <= stamp <= high and name == 'Graphics.Pipeline' and phase == 'X':
            step = event['args'].get('chrome_graphics_pipeline', {})
            if step.get('step') == 'STEP_DRAW_AND_SWAP':
                draw_durations[step['display_trace_id']] = event['dur']

    layers = [layer for layer, frames in page_frames.items() if len(frames) > 100]
    if len(layers) != 1:
        raise ValueError('Cannot isolate a single animated page layer.')
    layer = layers[0]
    frames = page_frames[layer]
    matching = [times for times in viz_tracks.values() if len(times & frames.keys()) > 100]
    if len(matching) != 1:
        raise ValueError('Cannot isolate a single Viz presentation track for the page.')
    timestamps = sorted(matching[0] & frames.keys())
    if len(timestamps) / len(frames) < .99:
        raise ValueError('Fewer than 99% of page presentations match Viz feedback.')
    intervals = [right - left for left, right in zip(timestamps, timestamps[1:])]
    long = sum(interval > 50_000 for interval in intervals)
    durations = [draw_durations[frames[stamp]] for stamp in timestamps if frames[stamp] in draw_durations]
    if len(durations) / len(timestamps) < .99:
        raise ValueError('Fewer than 99% of matched frames have a draw and swap slice.')
    return {
        'trace_file': path.name,
        'window_ms': (high - low) / 1000,
        'page_statuses': dict(statuses[layer]),
        'unique_page_presentations': len(frames),
        'viz_presentations': len(matching[0]),
        'matched_presentations': len(timestamps),
        'presentation_interval': {
            **distribution(intervals),
            'mean_fps': round(len(intervals) * 1_000_000 / sum(intervals), 2),
            'long_frames_gt_50ms': long,
            'long_frame_ratio': long / len(intervals),
        },
        'viz_draw_and_swap_cpu_wall_time': distribution(durations),
        'os_version': metadata.get('os-version'),
        'gpu_renderer': metadata.get('gpu-gl-renderer'),
        'gpu_driver_version': metadata.get('gpu-driver-version'),
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('baseline', type=Path)
    parser.add_argument('candidate', type=Path)
    args = parser.parse_args()
    baseline = summarize(args.baseline)
    candidate = summarize(args.candidate)
    before = baseline['presentation_interval']
    after = candidate['presentation_interval']
    print(json.dumps({
        'baseline': baseline,
        'candidate': candidate,
        'p95_delta_ms': round(after['p95_ms'] - before['p95_ms'], 3),
        'long_frame_ratio_delta': after['long_frame_ratio'] - before['long_frame_ratio'],
    }, indent=2))
