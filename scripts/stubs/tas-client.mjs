// Stand-in for `vscode-tas-client` (Microsoft's experimentation service),
// bundled in its place by scripts/prepare.mjs. It makes no network requests and
// reports every experiment as "not assigned", so callers use their defaults.

export const TargetPopulation = {
    Team: "team",
    Internal: "internal",
    Insiders: "insider",
    Public: "public",
};

class DisabledExperimentationService {
    initializePromise = Promise.resolve();
    initialFetch = Promise.resolve();

    isFlightEnabled() {
        return false;
    }
    isCachedFlightEnabled() {
        return Promise.resolve(false);
    }
    isFlightEnabledAsync() {
        return Promise.resolve(false);
    }
    getTreatmentVariable() {
        return undefined;
    }
    getTreatmentVariableAsync() {
        return Promise.resolve(undefined);
    }
    dispose() {}
}

export function getExperimentationService() {
    return new DisabledExperimentationService();
}

export function getExperimentationServiceAsync() {
    return Promise.resolve(new DisabledExperimentationService());
}

export function getExperimentationServiceFromConfig() {
    return new DisabledExperimentationService();
}
