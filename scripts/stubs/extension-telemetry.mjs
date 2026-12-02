// Stand-in for `@vscode/extension-telemetry`, bundled in its place by
// scripts/prepare.mjs. Every method does nothing, so this build never contacts
// Microsoft's telemetry endpoints, whatever the editor's telemetry setting is.

export class TelemetryReporter {
    telemetryLevel = "off";

    onDidChangeTelemetryLevel() {
        return { dispose() {} };
    }

    sendTelemetryEvent() {}
    sendRawTelemetryEvent() {}
    sendDangerousTelemetryEvent() {}
    sendTelemetryErrorEvent() {}
    sendDangerousTelemetryErrorEvent() {}
    sendDangerousTelemetryException() {}

    dispose() {
        return Promise.resolve();
    }
}

export default TelemetryReporter;
