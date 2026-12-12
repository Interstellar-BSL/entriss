/**
 * Ambient typings for HID IIFE scripts loaded via <script> tags.
 * Do not import @digitalpersona/websdk or @digitalpersona/fingerprint as Node modules.
 */

declare namespace WebSdk {
  type WebChannelOptionsData = {
    debug?: boolean;
    version?: number;
    reconnectAlways?: boolean;
    port?: number;
  };

  class WebChannelClient {
    constructor(path: string, options?: WebChannelOptionsData);
    onConnectionFailed(): void;
    onConnectionSucceed(): void;
    onDataReceivedBin(data: ArrayBuffer): void;
    onDataReceivedTxt(data: string): void;
    connect(attempts?: number): void;
    disconnect(): void;
    sendDataBin(data: ArrayBuffer): void;
    sendDataTxt(data: string): void;
    isConnected(): boolean;
  }
}

declare namespace Fingerprint {
  enum SampleFormat {
    Raw = 1,
    Intermediate = 2,
    Compressed = 3,
    PngImage = 5,
  }

  enum QualityCode {
    Good = 0,
  }

  interface DeviceInfo {
    DeviceID: string;
    eUidType: number;
    eDeviceModality: number;
    eDeviceTech: number;
  }

  class DeviceConnected {
    deviceUid: string;
  }
  class DeviceDisconnected {
    deviceUid: string;
  }
  class SamplesAcquired {
    deviceUid: string;
    sampleFormat: SampleFormat;
    samples: string;
  }
  class QualityReported {
    deviceUid: string;
    quality: number;
  }
  class ErrorOccurred {
    deviceUid: string;
    error: number;
  }
  class CommunicationFailed {}

  class WebApi {
    constructor(options?: WebSdk.WebChannelOptionsData);
    enumerateDevices(): Promise<string[]>;
    getDeviceInfo(deviceUid: string): Promise<DeviceInfo>;
    startAcquisition(sampleFormat: SampleFormat, deviceUid?: string): Promise<void>;
    stopAcquisition(deviceUid?: string): Promise<void>;
    onDeviceConnected?: (event: DeviceConnected) => void;
    onDeviceDisconnected?: (event: DeviceDisconnected) => void;
    onSamplesAcquired?: (event: SamplesAcquired) => void;
    onQualityReported?: (event: QualityReported) => void;
    onErrorOccurred?: (event: ErrorOccurred) => void;
    onAcquisitionStarted?: (event: unknown) => void;
    onAcquisitionStopped?: (event: unknown) => void;
    onCommunicationFailed?: (event: CommunicationFailed) => void;
    on(event: string, handler: (event: unknown) => void): WebApi;
    off(event?: string, handler?: (event: unknown) => void): WebApi;
  }
}

interface Window {
  WebSdk?: typeof WebSdk;
  Fingerprint?: typeof Fingerprint;
}
