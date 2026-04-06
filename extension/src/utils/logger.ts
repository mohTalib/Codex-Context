import * as vscode from "vscode";
import { EXTENSION_NAME } from "shared/constants";

export class Logger {
  private static channel: vscode.OutputChannel | null = null;

  static initialize(): void {
    this.channel = vscode.window.createOutputChannel(EXTENSION_NAME);
  }

  static info(message: string): void  { this.log("INFO",  message); }
  static warn(message: string): void  { this.log("WARN",  message); }
  static debug(message: string): void { this.log("DEBUG", message); }

  static error(message: string): void {
    this.log("ERROR", message);
    this.channel?.show(true);
  }

  static show(): void    { this.channel?.show(); }
  static dispose(): void { this.channel?.dispose(); this.channel = null; }

  private static log(level: string, message: string): void {
    const ts = new Date().toISOString().slice(11, 23);
    const line = `[${ts}] [${level}] ${message}`;
    this.channel ? this.channel.appendLine(line) : console.log(line);
  }
}
