package com.trustedconfigurator.browser.drivers

import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbDeviceConnection
import com.hoho.android.usbserial.driver.ProlificSerialDriver
import com.hoho.android.usbserial.driver.UsbSerialPort
import com.hoho.android.usbserial.driver.UsbSerialPort.ControlLine

class Pl2303Driver(device: UsbDevice, connection: UsbDeviceConnection) :
    BaseSerialDriver(device, connection) {
    override val name = "PL2303"
    private val port = ProlificSerialDriver(device).ports.single()

    override fun open() {
        port.open(connection)
        readEndpoint = port.readEndpoint
        writeEndpoint = port.writeEndpoint
        requireEndpoints()
    }

    override fun claimedInterfaces() = listOf(device.getInterface(0).id)

    override fun setParameters(baudRate: Int, dataBits: Int, stopBits: Int, parity: String) {
        require(baudRate in 1..12000000 && dataBits in 5..8 && stopBits in 1..2)
        val mode = when (parity.lowercase()) {
            "none" -> UsbSerialPort.PARITY_NONE
            "even" -> UsbSerialPort.PARITY_EVEN
            "odd" -> UsbSerialPort.PARITY_ODD
            else -> throw SerialDriverException("Invalid PL2303 parity")
        }
        port.setParameters(baudRate, dataBits, stopBits, mode)
    }

    override fun setControlSignals(dataTerminalReady: Boolean?, requestToSend: Boolean?, breakSignal: Boolean?) {
        dataTerminalReady?.let { port.setDTR(it) }
        requestToSend?.let { port.setRTS(it) }
        breakSignal?.let { port.setBreak(it) }
    }

    override fun readSignals(): ModemSignals {
        val lines = port.controlLines
        return ModemSignals(ControlLine.CD in lines, ControlLine.CTS in lines,
            ControlLine.RI in lines, ControlLine.DSR in lines)
    }

    override fun close() {
        super.close()
        if (port.isOpen) port.close()
    }
}
