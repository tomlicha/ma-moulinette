import Capacitor
import UIKit

/// Contrôleur de la WebView : celui de Capacitor, plus le plugin propre à l'application,
/// sans barre d'état (heure, batterie) : elle chevauchait les boutons du haut.
class MainViewController: CAPBridgeViewController {
    override var prefersStatusBarHidden: Bool { true }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(MoulinettePlugin())
    }
}
